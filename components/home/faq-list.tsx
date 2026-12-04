"use client";

import { useState } from "react";

const QUESTIONS = [
  ["How fast will a lawyer reply to my inquiry?", "Verified lawyers respond within 24 hours — usually much sooner."],
  ["Are the lawyers on the platform verified?", "Yes. Every lawyer and firm is licence-checked before they can list."],
  ["How much does a consultation cost?", "Consultations are fixed-price, shown upfront before you book."],
  ["Is my case information kept confidential?", "Always. Your details are shared only with the lawyer you choose."],
  ["Which areas of law do you cover?", "Family, criminal, property & tenancy, labour, company law and more."],
  ["Can I choose my own lawyer?", "Yes. Compare profiles, experience and fees, then pick who you want."],
  ["Can I consult online instead of in person?", "Most lawyers offer call or video consultations as well as office visits."],
  ["Are the legal guides and dictionary free?", "Yes — the guides hub, laws library and legal dictionary are free for everyone."],
  ["Can a lawyer help me draft or review documents?", "Yes. Agreements, notices, affidavits and contracts can be drafted or reviewed."],
  ["I'm a lawyer — how do I join?", "Pick a plan in Pricing, complete verification, and start receiving inquiries."],
  ["Which payment methods do you accept?", "Cards, bank transfer and popular mobile wallets are supported."],
  ["Can I cancel my plan anytime?", "Yes, plans can be cancelled anytime from your dashboard."],
];

export function FaqList() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <section id="faq">
      <span className="eyebrow">FAQs</span>
      <h2>Questions, answered</h2>
      <p className="sub" style={{ margin: "auto" }}>
        Quick answers to what clients and lawyers ask us most.
      </p>
      <div className="fq">
        <div className="fts">Answered daily · 9:00 AM</div>
        <div id="fql">
          {QUESTIONS.map(([question, answer], index) => {
            const open = openIndex === index;
            return (
              <div className={`fi${open ? " open" : ""}`} key={question}>
                <button
                  type="button"
                  className="ft"
                  aria-expanded={open}
                  aria-controls={`fa${index}`}
                  onClick={() => setOpenIndex(open ? null : index)}
                >
                  <span className="fbub">{question}</span>
                  <svg className="fic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                    <path d="M5 12h14" />
                    <path className="v" d="M12 5v14" />
                  </svg>
                </button>
                <div className="fa" id={`fa${index}`} role="region">
                  <div>
                    <div className="fans">{answer}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
