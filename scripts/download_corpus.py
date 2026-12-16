"""Download open legal datasets for Smart Attorney's Hybrid RAG corpus.

Sources:
1. Pakistani Statutes (PK): Hugging Face `AyeshaJadoon/Pakistan_Laws_Dataset`
   (+ `Mohsin245/Pakistan-Constitution-Dataset-3247` as backup/supplement)
2. Indian Case Law (IN): Hugging Face `opennyaiorg/InLegalNER`
3. UK Case Law (UK): UK National Archives Find Case Law Atom/XML API (`uksc`)

All downloads are saved under `data/raw_corpus/{pk_statutes,in_judgments,uk_judgments}`.
"""

from __future__ import annotations

import asyncio
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import httpx

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw_corpus"
PK_DIR = RAW_DIR / "pk_statutes"
IN_DIR = RAW_DIR / "in_judgments"
UK_DIR = RAW_DIR / "uk_judgments"

HF_ROWS_URL = "https://datasets-server.huggingface.co/rows"
HF_SPLITS_URL = "https://datasets-server.huggingface.co/splits"
UK_ATOM_URL = "https://caselaw.nationalarchives.gov.uk/atom.xml"

HEADERS = {
    "User-Agent": "SmartAttorney-FYP-CorpusBuilder/1.0 (+https://github.com/smart-attorney)"
}

# Core Pakistani statute keywords we want to prioritize
PK_CORE_KEYWORDS = [
    "pakistan penal code",
    "penal code",
    "code of civil procedure",
    "civil procedure",
    "code of criminal procedure",
    "criminal procedure",
    "constitution",
    "specific relief",
    "contract act",
    "qanun-e-shahadat",
    "qanun e shahadat",
    "shahadat",
    "family courts",
    "muslim family",
    "limitation act",
    "transfer of property",
    "anti-terrorism",
    "rent restriction",
    "guardians and wards",
    "arbitration act",
    "negotiable instruments",
    "land revenue",
    "nab",
    "national accountability",
    "electronic crimes",
    "peca",
]


async def get_hf_split(client: httpx.AsyncClient, dataset: str) -> tuple[str, str]:
    """Discover the first available (config, split) for a Hugging Face dataset."""
    resp = await client.get(HF_SPLITS_URL, params={"dataset": dataset}, timeout=30.0)
    resp.raise_for_status()
    splits = resp.json().get("splits", [])
    if not splits:
        raise RuntimeError(f"No splits found for Hugging Face dataset: {dataset}")
    # Prefer 'train' split
    for s in splits:
        if s.get("split") == "train":
            return s["config"], s["split"]
    return splits[0]["config"], splits[0]["split"]


async def fetch_hf_rows(
    client: httpx.AsyncClient,
    dataset: str,
    max_rows: int = 300,
    page_size: int = 100,
) -> list[dict[str, Any]]:
    """Fetch up to `max_rows` rows from Hugging Face Datasets Server."""
    config, split = await get_hf_split(client, dataset)
    rows: list[dict[str, Any]] = []
    offset = 0
    while len(rows) < max_rows:
        length = min(page_size, max_rows - len(rows))
        resp = await client.get(
            HF_ROWS_URL,
            params={
                "dataset": dataset,
                "config": config,
                "split": split,
                "offset": offset,
                "length": length,
            },
            timeout=45.0,
        )
        if resp.status_code == 422:
            break
        resp.raise_for_status()
        batch = resp.json().get("rows", [])
        if not batch:
            break
        rows.extend(item["row"] for item in batch if "row" in item)
        offset += len(batch)
        if len(batch) < length:
            break
        await asyncio.sleep(0.25)
    return rows


async def download_pk_statutes(client: httpx.AsyncClient) -> int:
    """Download Pakistani statutes directly from Hugging Face Hub repo files."""
    PK_DIR.mkdir(parents=True, exist_ok=True)
    out_file = PK_DIR / "pakistan_laws.json"
    constitution_file = PK_DIR / "pakistan_constitution.json"
    saved_count = 0

    if not out_file.exists() or out_file.stat().st_size < 1000:
        print("[PK] Listing files in AyeshaJadoon/Pakistan_Laws_Dataset via HF Hub API...")
        try:
            tree_url = "https://huggingface.co/api/datasets/AyeshaJadoon/Pakistan_Laws_Dataset/tree/main"
            resp = await client.get(tree_url, timeout=30.0)
            resp.raise_for_status()
            items = resp.json()

            # Check if files are in a subdirectory
            file_paths: list[str] = []
            for item in items:
                if item.get("type") == "file" and item.get("path", "").endswith((".json", ".jsonl", ".txt", ".csv")):
                    file_paths.append(item["path"])
                elif item.get("type") == "directory":
                    sub_resp = await client.get(f"{tree_url}/{item['path']}", timeout=30.0)
                    if sub_resp.status_code == 200:
                        for sub in sub_resp.json():
                            if sub.get("type") == "file" and sub.get("path", "").endswith((".json", ".jsonl", ".txt", ".csv")):
                                file_paths.append(sub["path"])

            print(f"[PK] Discovered {len(file_paths)} files in AyeshaJadoon/Pakistan_Laws_Dataset.")
            # Prioritize core statutes
            core_files = [p for p in file_paths if any(kw in p.lower() for kw in PK_CORE_KEYWORDS)]
            other_files = [p for p in file_paths if p not in core_files]
            target_files = core_files[:40] + other_files[:15]

            sem = asyncio.Semaphore(5)

            async def _dl_pk(path: str) -> dict[str, Any] | None:
                async with sem:
                    url = f"https://huggingface.co/datasets/AyeshaJadoon/Pakistan_Laws_Dataset/resolve/main/{path}"
                    try:
                        r = await client.get(url, timeout=30.0)
                        r.raise_for_status()
                        if path.endswith(".json"):
                            data = r.json()
                            if isinstance(data, dict):
                                data.setdefault("filename", Path(path).name)
                                return data
                            if isinstance(data, list) and data:
                                return {"filename": Path(path).name, "records": data}
                        else:
                            return {"filename": Path(path).name, "content": r.text}
                    except Exception:
                        return None

            downloaded = [d for d in await asyncio.gather(*(_dl_pk(p) for p in target_files)) if d]
            if downloaded:
                out_file.write_text(json.dumps(downloaded, ensure_ascii=False, indent=2), encoding="utf-8")
                saved_count += len(downloaded)
                print(f"[PK] Saved {len(downloaded)} Pakistani statute files -> {out_file}")
        except Exception as exc:
            print(f"[PK] Warning: AyeshaJadoon/Pakistan_Laws_Dataset Hub fetch failed: {exc}")
    else:
        existing = json.loads(out_file.read_text(encoding="utf-8"))
        saved_count += len(existing)
        print(f"[PK] Reusing existing {len(existing)} statutes from {out_file}")

    if not constitution_file.exists() or constitution_file.stat().st_size < 1000:
        print("[PK] Fetching Pakistani statute QA/citations (Mohsin245/Pakistan-Constitution-Dataset-3247)...")
        try:
            const_rows = await fetch_hf_rows(
                client, "Mohsin245/Pakistan-Constitution-Dataset-3247", max_rows=400, page_size=100
            )
            constitution_file.write_text(
                json.dumps(const_rows, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            saved_count += len(const_rows)
            print(f"[PK] Saved {len(const_rows)} PK statute/constitution records -> {constitution_file}")
        except Exception as exc:
            print(f"[PK] Note: Constitution supplement skipped ({exc})")
    else:
        existing_c = json.loads(constitution_file.read_text(encoding="utf-8"))
        saved_count += len(existing_c)
        print(f"[PK] Reusing existing {len(existing_c)} records from {constitution_file}")

    return saved_count


async def download_in_judgments(client: httpx.AsyncClient, max_rows: int = 2000) -> int:
    """Download Indian Supreme Court judgments from public Hugging Face datasets."""
    IN_DIR.mkdir(parents=True, exist_ok=True)
    out_file = IN_DIR / "in_judgments.json"

    if out_file.exists() and out_file.stat().st_size > 1000:
        existing = json.loads(out_file.read_text(encoding="utf-8"))
        if len(existing) >= min(max_rows, 1500):
            print(f"[IN] Reusing existing {len(existing)} Indian judgments from {out_file}")
            return len(existing)
        print(f"[IN] Existing file only has {len(existing)} rows; upgrading to up to {max_rows} rows...")

    candidates = [
        "lakshyakumarsaini07/india-case-legal-rag",
        "debkanchan/supreme-court-of-india-judgements",
        "vihaannnn/Indian-Supreme-Court-Judgements-Chunked",
        "Shreyasrao/Indian-law-supreme-court-judgements-2016",
    ]
    for ds in candidates:
        print(f"[IN] Trying public Hugging Face dataset: {ds}...")
        try:
            rows = await fetch_hf_rows(client, ds, max_rows=max_rows, page_size=100)
            if rows:
                out_file.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
                print(f"[IN] Saved {len(rows)} Indian judgment records from {ds} -> {out_file}")
                return len(rows)
        except Exception as exc:
            print(f"[IN] Skipping {ds} ({exc})")

    print("[IN] Warning: All Hugging Face Indian judgment candidates failed.")
    return 0


async def download_uk_judgments(client: httpx.AsyncClient, max_cases: int = 60) -> int:
    """Download UK Supreme Court judgments from UK National Archives Find Case Law API."""
    UK_DIR.mkdir(parents=True, exist_ok=True)
    out_file = UK_DIR / "uksc_judgments.json"

    if out_file.exists() and out_file.stat().st_size > 1000:
        existing = json.loads(out_file.read_text(encoding="utf-8"))
        print(f"[UK] Reusing existing {len(existing)} UKSC judgments from {out_file}")
        return len(existing)

    print(f"[UK] Fetching up to {max_cases} UKSC judgments from caselaw.nationalarchives.gov.uk...")
    atom_ns = {"atom": "http://www.w3.org/2005/Atom", "tna": "https://caselaw.nationalarchives.gov.uk/akn"}

    entries: list[dict[str, str]] = []
    page = 1
    while len(entries) < max_cases and page <= 6:
        try:
            resp = await client.get(
                UK_ATOM_URL,
                params={"court": "uksc", "page": page},
                timeout=30.0,
            )
            resp.raise_for_status()
            root = ET.fromstring(resp.text)
            page_entries = root.findall("atom:entry", atom_ns)
            if not page_entries:
                break
            for entry in page_entries:
                title = (entry.findtext("atom:title", default="", namespaces=atom_ns) or "").strip()
                updated = (entry.findtext("atom:updated", default="", namespaces=atom_ns) or "").strip()
                uri = ""
                for link in entry.findall("atom:link", atom_ns):
                    href = link.attrib.get("href", "")
                    rel = link.attrib.get("rel", "")
                    if href.endswith("/data.xml"):
                        uri = href
                        break
                    if rel == "alternate" and "caselaw.nationalarchives.gov.uk/" in href:
                        uri = href.rstrip("/") + "/data.xml"
                if uri:
                    entries.append({"title": title, "updated": updated, "xml_url": uri})
                if len(entries) >= max_cases:
                    break
            page += 1
            await asyncio.sleep(0.25)
        except Exception as exc:
            print(f"[UK] Warning on Atom page {page}: {exc}")
            break

    print(f"[UK] Found {len(entries)} UKSC entries; fetching XML bodies...")

    sem = asyncio.Semaphore(5)

    async def _fetch_one(item: dict[str, str]) -> dict[str, Any] | None:
        async with sem:
            try:
                r = await client.get(item["xml_url"], timeout=30.0)
                r.raise_for_status()
                xml_root = ET.fromstring(r.text)
                # Extract neutral citation if present
                cite_match = re.search(r"(\[\d{4}\]\s*UKSC\s*\d+)", item["title"], re.IGNORECASE)
                citation = cite_match.group(1) if cite_match else ""
                if not citation:
                    # Try URL pattern /uksc/2024/12/data.xml
                    m = re.search(r"/uksc/(\d{4})/(\d+)/data\.xml", item["xml_url"])
                    if m:
                        citation = f"[{m.group(1)}] UKSC {m.group(2)}"
                # Extract readable paragraphs from Akoma Ntoso body
                paragraphs: list[str] = []
                for elem in xml_root.iter():
                    tag = elem.tag.split("}")[-1]
                    if tag in ("p", "heading"):
                        txt = "".join(elem.itertext()).strip()
                        txt = re.sub(r"\s+", " ", txt)
                        if len(txt) >= 25:
                            paragraphs.append(txt)
                full_text = "\n\n".join(paragraphs)
                if len(full_text) < 200:
                    return None
                return {
                    "citation": citation or item["title"][:80],
                    "title": item["title"],
                    "updated": item["updated"],
                    "source_url": item["xml_url"],
                    "content": full_text,
                }
            except Exception:
                return None

    results = await asyncio.gather(*(_fetch_one(e) for e in entries))
    judgments = [r for r in results if r is not None]
    out_file.write_text(json.dumps(judgments, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[UK] Saved {len(judgments)} UKSC judgments -> {out_file}")
    return len(judgments)


async def main() -> None:
    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True) as client:
        pk_count = await download_pk_statutes(client)
        in_count = await download_in_judgments(client, max_rows=2000)
        uk_count = await download_uk_judgments(client, max_cases=60)

    print("\n=== Download Summary ===")
    print(f"PK records: {pk_count}")
    print(f"IN records: {in_count}")
    print(f"UK records: {uk_count}")
    if pk_count + in_count + uk_count == 0:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
