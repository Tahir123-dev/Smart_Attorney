"""Module 4.1 Encrypted Document Storage Service (MinIO / AWS S3 + Local Fallback).

All uploaded legal documents are encrypted at rest using authenticated AES-256-GCM
(`SAENC1` envelope: 6-byte magic + 12-byte random nonce + ciphertext + 16-byte tag)
before being stored in MinIO/S3 (or encrypted local disk when MinIO is not configured).
"""

from __future__ import annotations

import asyncio
import hashlib
import os
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import structlog

from app.config import settings

logger = structlog.get_logger(__name__)

try:
    import boto3
    from botocore.config import Config as BotoConfig
    from botocore.exceptions import ClientError

    _BOTO3_AVAILABLE = True
except ImportError:
    _BOTO3_AVAILABLE = False

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    _AESGCM_AVAILABLE = True
except ImportError:
    _AESGCM_AVAILABLE = False

_ENC_MAGIC = b"SAENC1"
_NONCE_LEN = 12


@dataclass(frozen=True)
class StoredObject:
    """Metadata returned after persisting a document."""

    storage_key: str
    storage_backend: str  # "minio" or "local"
    is_encrypted: bool


class DocumentStorageService:
    """Encrypts and stores legal documents in MinIO/S3 with automatic local fallback."""

    def __init__(self) -> None:
        self._s3_client: Any = None
        self._bucket_ready = False

    def _derive_key(self) -> bytes:
        seed = (settings.STORAGE_ENCRYPTION_KEY or settings.SECRET_KEY or "smart-attorney-key").encode("utf-8")
        return hashlib.sha256(seed).digest()  # 256-bit key

    def encrypt_bytes(self, plaintext: bytes) -> tuple[bytes, bool]:
        """Encrypt raw bytes with AES-256-GCM. Returns (payload, is_encrypted)."""
        if not _AESGCM_AVAILABLE:
            logger.warning("cryptography_unavailable_storing_unencrypted")
            return plaintext, False
        nonce = os.urandom(_NONCE_LEN)
        aesgcm = AESGCM(self._derive_key())
        ciphertext = aesgcm.encrypt(nonce, plaintext, associated_data=None)
        return _ENC_MAGIC + nonce + ciphertext, True

    def decrypt_bytes(self, payload: bytes) -> bytes:
        """Decrypt AES-256-GCM payload; passes through legacy unencrypted payloads unchanged."""
        if not payload.startswith(_ENC_MAGIC):
            return payload
        if not _AESGCM_AVAILABLE:
            raise RuntimeError("cryptography package is required to decrypt stored documents.")
        nonce = payload[len(_ENC_MAGIC) : len(_ENC_MAGIC) + _NONCE_LEN]
        ciphertext = payload[len(_ENC_MAGIC) + _NONCE_LEN :]
        aesgcm = AESGCM(self._derive_key())
        return aesgcm.decrypt(nonce, ciphertext, associated_data=None)

    def _get_s3_client(self) -> Any:
        if not (_BOTO3_AVAILABLE and settings.MINIO_ENDPOINT.strip()):
            return None
        if self._s3_client is None:
            self._s3_client = boto3.client(
                "s3",
                endpoint_url=settings.MINIO_ENDPOINT.strip(),
                aws_access_key_id=settings.MINIO_ACCESS_KEY or "minioadmin",
                aws_secret_access_key=settings.MINIO_SECRET_KEY or "minioadmin123",
                region_name=settings.MINIO_REGION or "us-east-1",
                config=BotoConfig(
                    signature_version="s3v4",
                    s3={"addressing_style": "path"},
                    connect_timeout=5,
                    read_timeout=15,
                    retries={"max_attempts": 2},
                ),
            )
        return self._s3_client

    def _ensure_bucket(self, client: Any) -> None:
        if self._bucket_ready:
            return
        bucket = settings.MINIO_BUCKET
        try:
            client.head_bucket(Bucket=bucket)
        except ClientError:
            client.create_bucket(Bucket=bucket)
            logger.info("minio_bucket_created", bucket=bucket)
        self._bucket_ready = True

    def _put_sync(self, safe_name: str, data: bytes, mime_type: str) -> StoredObject:
        payload, is_encrypted = self.encrypt_bytes(data)
        obj_name = f"{safe_name}.enc" if is_encrypted else safe_name
        s3_key = f"documents/{obj_name}"

        client = self._get_s3_client()
        if client is not None:
            try:
                self._ensure_bucket(client)
                client.put_object(
                    Bucket=settings.MINIO_BUCKET,
                    Key=s3_key,
                    Body=payload,
                    ContentType="application/octet-stream" if is_encrypted else mime_type,
                    Metadata={
                        "encryption": "AES-256-GCM" if is_encrypted else "none",
                        "original-mime": mime_type,
                    },
                )
                logger.info(
                    "document_stored_minio",
                    bucket=settings.MINIO_BUCKET,
                    key=s3_key,
                    encrypted=is_encrypted,
                    bytes=len(payload),
                )
                return StoredObject(
                    storage_key=s3_key,
                    storage_backend="minio",
                    is_encrypted=is_encrypted,
                )
            except Exception as exc:
                logger.warning("minio_upload_failed_falling_back_to_local", error=str(exc))

        upload_dir = Path(settings.UPLOAD_DIR)
        upload_dir.mkdir(parents=True, exist_ok=True)
        dest = upload_dir / obj_name
        dest.write_bytes(payload)
        logger.info("document_stored_local", path=str(dest), encrypted=is_encrypted, bytes=len(payload))
        return StoredObject(
            storage_key=obj_name,
            storage_backend="local",
            is_encrypted=is_encrypted,
        )

    def _get_sync(self, storage_key: str, storage_backend: str = "local") -> bytes:
        if storage_backend == "minio":
            client = self._get_s3_client()
            if client is None:
                raise RuntimeError("MinIO client is not configured to read object: " + storage_key)
            resp = client.get_object(Bucket=settings.MINIO_BUCKET, Key=storage_key)
            raw = resp["Body"].read()
            return self.decrypt_bytes(raw)

        path = Path(settings.UPLOAD_DIR) / storage_key
        if not path.is_file():
            raise FileNotFoundError(f"Stored file missing on disk: {path}")
        return self.decrypt_bytes(path.read_bytes())

    async def save_document(self, safe_name: str, data: bytes, mime_type: str) -> StoredObject:
        """Async wrapper to encrypt and persist a document."""
        return await asyncio.to_thread(self._put_sync, safe_name, data, mime_type)

    async def read_document(self, storage_key: str, storage_backend: str = "local") -> bytes:
        """Async wrapper to fetch and decrypt a document."""
        return await asyncio.to_thread(self._get_sync, storage_key, storage_backend)

    @contextmanager
    def decrypted_temp_file(
        self,
        plaintext: bytes,
        suffix: str = ".pdf",
    ) -> Iterator[Path]:
        """Write decrypted bytes to a temporary file and securely remove it on exit."""
        tmp_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(plaintext)
                tmp_path = Path(tmp.name)
            yield tmp_path
        finally:
            if tmp_path is not None and tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass


storage_service = DocumentStorageService()
