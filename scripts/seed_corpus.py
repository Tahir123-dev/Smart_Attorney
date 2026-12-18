from __future__ import annotations

import asyncio
import os
import sys

# Ensure backend path is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import async_session_factory
from app.models.corpus import LegalCorpusChunk
from app.services.rag_pipeline import RAGPipeline


SEED_DATA = [
    {
        "jurisdiction": "PK",
        "doc_type": "STATUTE",
        "citation": "PPC 1860, Section 420",
        "title": "Pakistan Penal Code, 1860 - Section 420: Cheating and dishonestly inducing delivery of property",
        "content": (
            "Whoever cheats and thereby dishonestly induces the person deceived to deliver any property to any person, "
            "or to make, alter or destroy the whole or any part of a valuable security, or anything which is signed or sealed, "
            "and which is capable of being converted into a valuable security, shall be punished with imprisonment of either "
            "description for a term which may extend to seven years, and shall also be liable to fine."
        ),
        "metadata_": {"act": "Pakistan Penal Code", "year": 1860, "section": "420", "category": "Criminal"},
    },
    {
        "jurisdiction": "PK",
        "doc_type": "STATUTE",
        "citation": "CPC 1908, Order XXXIX Rules 1 & 2",
        "title": "Code of Civil Procedure, 1908 - Order XXXIX: Temporary Injunctions and Interlocutory Orders",
        "content": (
            "Where in any suit it is proved by affidavit or otherwise that any property in dispute in a suit is in danger of being "
            "wasted, damaged or alienated by any party to the suit, or wrongfully sold in execution of a decree, the Court may by order "
            "grant a temporary injunction to restrain such act, or make such other order for the purpose of staying and preventing the wasting, "
            "damaging, alienation, sale, removal or disposition of the property as the Court thinks fit, until the disposal of the suit or until further orders."
        ),
        "metadata_": {"act": "Code of Civil Procedure", "year": 1908, "order": "XXXIX", "category": "Civil Procedure"},
    },
    {
        "jurisdiction": "PK",
        "doc_type": "STATUTE",
        "citation": "Specific Relief Act 1877, Section 42",
        "title": "Specific Relief Act, 1877 - Section 42: Discretion of court as to declaration of status or right",
        "content": (
            "Any person entitled to any legal character, or to any right as to any property, may institute a suit against any person denying, "
            "or interested to deny, his title to such character or right, and the court may in its discretion make therein a declaration "
            "that he is so entitled, and the plaintiff need not in such suit ask for any further relief: Provided that no court shall make "
            "any such declaration where the plaintiff, being able to seek further relief than a mere declaration of title, omits to do so."
        ),
        "metadata_": {"act": "Specific Relief Act", "year": 1877, "section": "42", "category": "Civil Law"},
    },
    {
        "jurisdiction": "PK",
        "doc_type": "STATUTE",
        "citation": "CrPC 1898, Section 497",
        "title": "Code of Criminal Procedure, 1898 - Section 497: When bail may be taken in cases of non-bailable offence",
        "content": (
            "When any person accused of non-bailable offence is arrested or detained without warrant by an officer in charge of a police-station, "
            "or appears or is brought before a Court, he may be released on bail, but he shall not be so released if there appear reasonable "
            "grounds for believing that he has been guilty of an offence punishable with death or imprisonment for life or imprisonment for 10 years."
        ),
        "metadata_": {"act": "Code of Criminal Procedure", "year": 1898, "section": "497", "category": "Criminal Procedure"},
    },
    {
        "jurisdiction": "PK",
        "doc_type": "JUDGMENT",
        "citation": "2023 SCMR 1234",
        "title": "Supreme Court of Pakistan - Muhammad Aslam v. State - Principles of Pre-Arrest and Post-Arrest Bail",
        "content": (
            "Held: The grant of bail under Section 497 Cr.P.C. in cases not falling within the prohibitory clause is a rule and refusal is an exception. "
            "Bail cannot be withheld as a punishment prior to conviction. Where evidence on record requires further inquiry into the guilt of the accused, "
            "benefit of reasonable doubt at bail stage must extend in favor of the petitioner."
        ),
        "metadata_": {"court": "Supreme Court of Pakistan", "year": 2023, "reporter": "SCMR", "topic": "Criminal Bail"},
    },
    {
        "jurisdiction": "PK",
        "doc_type": "JUDGMENT",
        "citation": "PLD 2021 SC 456",
        "title": "Supreme Court of Pakistan - Tariq Mehmood v. Federation of Pakistan - Three Ingredients for Temporary Injunction",
        "content": (
            "Held: To obtain interim relief under Order XXXIX Rules 1 & 2 C.P.C., the plaintiff must satisfy three co-existing requirements: "
            "1. A strong prima facie case; 2. Balance of convenience lying in favor of granting the injunction; and 3. Irreparable loss or injury "
            "which cannot be adequately compensated in terms of monetary damages if the injunction is refused."
        ),
        "metadata_": {"court": "Supreme Court of Pakistan", "year": 2021, "reporter": "PLD", "topic": "Injunctions"},
    },
    {
        "jurisdiction": "UK",
        "doc_type": "JUDGMENT",
        "citation": "[1975] AC 396 (American Cyanamid)",
        "title": "House of Lords (UK) - American Cyanamid Co v Ethicon Ltd - Principles Governing Interlocutory Injunctions",
        "content": (
            "Held (Persuasive Authority): In applications for interlocutory injunctions, the court should first determine whether there is a serious "
            "question to be tried. If so, the governing consideration is whether the balance of convenience favours the grant or refusal of an injunction, "
            "and whether damages would be an adequate remedy."
        ),
        "metadata_": {"court": "House of Lords (UK)", "year": 1975, "topic": "Interlocutory Injunctions", "authority_type": "Persuasive"},
    },
    {
        "jurisdiction": "IN",
        "doc_type": "JUDGMENT",
        "citation": "AIR 1990 SC 867",
        "title": "Supreme Court of India - Dorab Cawasji Warden v. Coomi Sorab Warden - Mandatory Injunction Standard",
        "content": (
            "Held (Persuasive Authority): The relief of interlocutory mandatory injunction is granted generally to preserve or restore the status quo "
            "of the last non-contested status which preceded the pending controversy. The court must be satisfied that the case is one of exceptional gravity."
        ),
        "metadata_": {"court": "Supreme Court of India", "year": 1990, "topic": "Mandatory Injunction", "authority_type": "Persuasive"},
    },
]


async def seed() -> None:
    jsonl_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "data", "processed", "corpus_chunks.jsonl")
    )
    if os.path.isfile(jsonl_path):
        print(f"Found built legal corpus at {jsonl_path}; running batch ingestion...")
        from pathlib import Path
        from ingest_corpus import ingest

        await ingest(jsonl_path=Path(jsonl_path))
        return

    print("Connecting to database and seeding fallback legal corpus...")
    rag = RAGPipeline()

    async with async_session_factory() as session:
        for idx, item in enumerate(SEED_DATA, start=1):
            # Check if chunk already exists to ensure idempotency
            stmt = select(LegalCorpusChunk).where(LegalCorpusChunk.citation == item["citation"])
            existing = (await session.execute(stmt)).scalar_one_or_none()

            if existing:
                print(f"[{idx}/{len(SEED_DATA)}] Already exists: {item['citation']} (skipping)")
                continue

            emb = await rag.semantic_embedding(item["content"])
            chunk = LegalCorpusChunk(
                jurisdiction=item["jurisdiction"],
                doc_type=item["doc_type"],
                citation=item["citation"],
                title=item["title"],
                content=item["content"],
                metadata_=item["metadata_"],
                embedding=emb,
            )
            session.add(chunk)
            print(f"[{idx}/{len(SEED_DATA)}] Added {item['citation']} - {item['title'][:50]}...")

        await session.commit()
    print("Database seeding completed successfully!")


if __name__ == "__main__":
    asyncio.run(seed())
