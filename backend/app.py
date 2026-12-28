"""
BriefReady Backend API
Team: VitalSpark | Solo Leader: Yuvraj Prafulla Mahajan

A zero-assumption FastAPI service that transforms a raw pasted client project
request into a quote-grounded, structured classification, vague-term report,
editable project brief, deliverables checklist, and prioritized questions.
"""

from __future__ import annotations

import re
from typing import List, Literal, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Constants & Domain Configuration
# ---------------------------------------------------------------------------

CORE_DIMENSIONS = [
    "Scope / Pages",
    "Core Features",
    "Content & Assets Provider",
    "Deadline / Timeline",
    "Budget / Constraints",
    "Definition of Done",
]

VAGUE_TERMS_CATALOG: dict[str, str] = {
    "modern": "Subjective visual style—clarify preferred references, typography, and brand direction.",
    "simple": "Ambiguous complexity—confirm exact page count, interactions, and features to exclude.",
    "clean": "Subjective layout preference—share 2-3 example sites or design inspirations to align expectations.",
    "asap": "No concrete delivery date—agree on a specific target launch date and milestone check-ins.",
    "quickly": "Unbounded turnaround—define exact calendar days or weeks for design, build, and launch.",
    "fast": "Could mean delivery speed or site performance—confirm both timeline and load-time targets.",
    "jaldi": "Informal urgency term (Hinglish for 'quickly')—pin down a concrete deadline and scope priority.",
    "affordable": "No numeric ceiling—confirm an exact budget range before proposing scope or technology.",
    "cheap": "Unclear cost target—specify the maximum budget and which features can be deferred to phase 2.",
    "nice": "Subjective quality bar—define concrete visual references and functional acceptance criteria.",
    "user-friendly": "Broad UX goal—specify target audience, mobile/desktop priority, and key user journeys.",
    "scalable": "Unbounded growth requirement—clarify expected traffic, content volume, and future integrations.",
    "basic": "Unclear MVP boundary—list the exact must-have features versus nice-to-have items.",
}

StatusLiteral = Literal["Confirmed", "Unclear", "Missing"]
DisplayStatusLiteral = Literal["Confirmed", "Unclear / To be confirmed", "Missing"]
PriorityLiteral = Literal["High", "Medium"]

# ---------------------------------------------------------------------------
# Pydantic v2 Models
# ---------------------------------------------------------------------------


class AnalyzeRequest(BaseModel):
    text: str = Field(..., min_length=1, description="Raw pasted client project request")


class RequirementItem(BaseModel):
    id: str
    dimension: str
    label: str
    value: str
    status: StatusLiteral
    display_status: DisplayStatusLiteral
    quote: Optional[str] = None
    verified: bool = False
    verification_note: str = ""


class VagueFlag(BaseModel):
    id: str
    term: str
    sentence: str
    reason: str
    verified: bool = True


class BriefField(BaseModel):
    id: str
    dimension: str
    label: str
    value: str
    status: DisplayStatusLiteral
    quote: Optional[str] = None


class ChecklistItem(BaseModel):
    id: str
    dimension: str
    task: str
    status: DisplayStatusLiteral
    checked: bool = False
    quote: Optional[str] = None


class ClientQuestion(BaseModel):
    id: str
    dimension: str
    priority: PriorityLiteral
    question: str
    reason: str


class AnalysisResponse(BaseModel):
    original_text: str
    engine: str
    items: List[RequirementItem]
    vague_flags: List[VagueFlag]
    brief: List[BriefField]
    checklist: List[ChecklistItem]
    questions: List[ClientQuestion]
    summary: dict[str, int]


# ---------------------------------------------------------------------------
# Deterministic Text Utilities & Quote Verification Validator
# ---------------------------------------------------------------------------


def normalize_whitespace(text: str) -> str:
    """Collapse runs of whitespace and strip leading/trailing spaces."""
    return re.sub(r"\s+", " ", text or "").strip()


def split_sentences(text: str) -> List[str]:
    """Split raw text into non-empty sentences/lines while preserving exact substrings."""
    # Split on sentence-ending punctuation followed by whitespace, or line breaks.
    chunks = re.split(r"(?<=[.!?])\s+|\r?\n+", text.strip())
    return [c.strip() for c in chunks if c.strip()]


def verify_quote(quote: Optional[str], original_text: str) -> bool:
    """
    Deterministic Quote Verification Validator.

    Returns True iff `quote` is non-empty and appears as an exact
    (case-insensitive, whitespace-normalized) substring of `original_text`.
    """
    if not quote:
        return False
    norm_quote = normalize_whitespace(quote).lower()
    norm_source = normalize_whitespace(original_text).lower()
    if not norm_quote or not norm_source:
        return False
    return norm_quote in norm_source


def enforce_quote_grounding(item: RequirementItem, original_text: str) -> RequirementItem:
    """
    Guarantee zero silent assumptions:
    - Any Confirmed or Unclear item MUST carry a verified quote from original_text.
    - If quote verification fails, automatically downgrade to Unclear / To be confirmed.
    - Missing items never claim confirmation and are explicitly marked unverified.
    """
    if item.status == "Missing":
        item.quote = None
        item.verified = False
        item.display_status = "Missing"
        item.verification_note = "Not mentioned in the original request."
        return item

    is_valid = verify_quote(item.quote, original_text)
    if is_valid:
        item.verified = True
        if item.status == "Confirmed":
            item.display_status = "Confirmed"
            item.verification_note = "Verified exact quote in original request."
        else:
            item.display_status = "Unclear / To be confirmed"
            item.verification_note = "Verified quote found, but wording is ambiguous."
    else:
        item.status = "Unclear"
        item.verified = False
        item.display_status = "Unclear / To be confirmed"
        item.quote = None
        item.verification_note = (
            "Downgraded automatically: quote could not be verified as an exact "
            "substring of the original text."
        )
    return item


# ---------------------------------------------------------------------------
# Deterministic Vague-Term Detector
# ---------------------------------------------------------------------------


def detect_vague_terms(original_text: str) -> List[VagueFlag]:
    """Flag ambiguous words in the pasted text along with the exact sentence."""
    sentences = split_sentences(original_text)
    flags: List[VagueFlag] = []
    seen_terms: set[tuple[str, str]] = set()
    counter = 1

    for sentence in sentences:
        for term, reason in VAGUE_TERMS_CATALOG.items():
            # Word-boundary match so e.g. 'fast' doesn't match 'breakfast'
            pattern = re.compile(rf"(?<!\w){re.escape(term)}(?!\w)", re.IGNORECASE)
            match = pattern.search(sentence)
            if match:
                dedupe_key = (term.lower(), normalize_whitespace(sentence).lower())
                if dedupe_key in seen_terms:
                    continue
                seen_terms.add(dedupe_key)
                matched_text = match.group(0)
                flags.append(
                    VagueFlag(
                        id=f"vague-{counter}",
                        term=matched_text,
                        sentence=sentence,
                        reason=reason,
                        verified=verify_quote(sentence, original_text),
                    )
                )
                counter += 1

    return flags


# ---------------------------------------------------------------------------
# Deterministic Rule-Based Extractor (Pluggable Interface for Future LLM)
# ---------------------------------------------------------------------------


def _find_matching_sentence(sentences: List[str], pattern: re.Pattern[str]) -> Optional[str]:
    for s in sentences:
        if pattern.search(s):
            return s
    return None


def _extract_pages(sentences: List[str]) -> List[RequirementItem]:
    items: List[RequirementItem] = []
    page_patterns = [
        ("Home page", re.compile(r"\bhome\s*(?:page)?\b", re.IGNORECASE)),
        ("About page", re.compile(r"\babout(?:\s+us)?\s*(?:page)?\b", re.IGNORECASE)),
        ("Menu / Services page", re.compile(r"\b(menu|services?|catalog|products?|shop)\s*(?:page)?\b", re.IGNORECASE)),
        ("Contact page", re.compile(r"\bcontact(?:\s+us)?\s*(?:page)?\b", re.IGNORECASE)),
        ("Gallery / Portfolio page", re.compile(r"\b(gallery|portfolio|showcase|work)\s*(?:page)?\b", re.IGNORECASE)),
        ("Pricing page", re.compile(r"\bpricing\s*(?:page)?\b", re.IGNORECASE)),
        ("Blog page", re.compile(r"\bblog\s*(?:page)?\b", re.IGNORECASE)),
        ("FAQ page", re.compile(r"\bfaq\s*(?:page)?\b", re.IGNORECASE)),
    ]

    found_pages: List[tuple[str, str]] = []
    for label, regex in page_patterns:
        for s in sentences:
            if regex.search(s):
                # Avoid treating "contact form" alone as a confirmed standalone Contact page
                if label == "Contact page" and re.search(r"\bcontact\s+form\b", s, re.IGNORECASE) and not re.search(r"\bcontact(?:\s+us)?\s+page\b", s, re.IGNORECASE):
                    continue
                found_pages.append((label, s))
                break

    # Check for explicit numeric page count e.g. "5-page", "3 pages"
    count_regex = re.compile(r"\b(\d+)\s*[-\s]?\s*pages?\b", re.IGNORECASE)
    count_sentence = _find_matching_sentence(sentences, count_regex)

    idx = 1
    if count_sentence:
        match = count_regex.search(count_sentence)
        exact_quote = match.group(0) if match else count_sentence
        items.append(
            RequirementItem(
                id=f"scope-count-{idx}",
                dimension="Scope / Pages",
                label="Page count",
                value=f"{match.group(1)} pages requested" if match else "Explicit page count mentioned",
                status="Confirmed",
                display_status="Confirmed",
                quote=exact_quote,
            )
        )
        idx += 1

    for label, sentence in found_pages:
        items.append(
            RequirementItem(
                id=f"scope-{idx}",
                dimension="Scope / Pages",
                label=label,
                value=f"Include {label}",
                status="Confirmed",
                display_status="Confirmed",
                quote=sentence,
            )
        )
        idx += 1

    # Detect vague scope phrases when no concrete pages are found
    generic_site = _find_matching_sentence(
        sentences,
        re.compile(r"\b(website|web\s*app|site|landing\s*page|store|portal)\b", re.IGNORECASE),
    )
    if generic_site and not found_pages and not count_sentence:
        items.append(
            RequirementItem(
                id=f"scope-{idx}",
                dimension="Scope / Pages",
                label="Full page list",
                value="Website mentioned without a defined page or screen list",
                status="Unclear",
                display_status="Unclear / To be confirmed",
                quote=generic_site,
            )
        )
    elif generic_site and found_pages and not count_sentence:
        # Check if user explicitly asked for additional unnamed pages or general "website"
        items.append(
            RequirementItem(
                id=f"scope-{idx}",
                dimension="Scope / Pages",
                label="Additional pages & site map",
                value="Confirm whether any other pages (e.g., Menu, About, Privacy) are needed",
                status="Unclear",
                display_status="Unclear / To be confirmed",
                quote=generic_site,
            )
        )
    elif not items:
        items.append(
            RequirementItem(
                id="scope-missing",
                dimension="Scope / Pages",
                label="Page list & site scope",
                value="No pages, screens, or deliverables specified",
                status="Missing",
                display_status="Missing",
            )
        )

    return items


def _extract_features(sentences: List[str]) -> List[RequirementItem]:
    items: List[RequirementItem] = []
    feature_patterns = [
        ("Contact form", re.compile(r"\bcontact\s+form\b", re.IGNORECASE)),
        ("Online ordering / Checkout", re.compile(r"\b(online\s+order(?:ing)?|cart|checkout|e-?commerce)\b", re.IGNORECASE)),
        ("Payment integration", re.compile(r"\b(payment|stripe|razorpay|paypal|upi)\b", re.IGNORECASE)),
        ("Booking / Appointment system", re.compile(r"\b(booking|appointment|reservation|schedule)\b", re.IGNORECASE)),
        ("Authentication / Login", re.compile(r"\b(login|sign\s*up|auth(?:entication)?|user\s+account)\b", re.IGNORECASE)),
        ("Admin dashboard / CMS", re.compile(r"\b(admin\s*(?:panel|dashboard)|cms|manage\s+content|dashboard)\b", re.IGNORECASE)),
        ("Search / Filtering", re.compile(r"\b(search|filter(?:ing)?)\b", re.IGNORECASE)),
        ("Email / Newsletter signup", re.compile(r"\b(newsletter|subscribe|email\s+list)\b", re.IGNORECASE)),
        ("Map / Location embed", re.compile(r"\b(google\s+map|map|directions?|store\s+locator)\b", re.IGNORECASE)),
        ("WhatsApp / Chat button", re.compile(r"\b(whatsapp|live\s+chat|chatbot)\b", re.IGNORECASE)),
        ("Analytics / Tracking", re.compile(r"\b(analytics|google\s+analytics|tracking|pixel)\b", re.IGNORECASE)),
        ("SEO setup", re.compile(r"\b(seo|search\s+engine\s+optimization)\b", re.IGNORECASE)),
        ("Mobile responsiveness", re.compile(r"\b(mobile[-\s]*friendly|responsive)\b", re.IGNORECASE)),
    ]

    idx = 1
    for label, regex in feature_patterns:
        sentence = _find_matching_sentence(sentences, regex)
        if sentence:
            match = regex.search(sentence)
            items.append(
                RequirementItem(
                    id=f"feature-{idx}",
                    dimension="Core Features",
                    label=label,
                    value=f"Implement {label}",
                    status="Confirmed",
                    display_status="Confirmed",
                    quote=sentence if len(sentence) <= 140 else (match.group(0) if match else sentence),
                )
            )
            idx += 1

    if not items:
        vague_feat = _find_matching_sentence(
            sentences,
            re.compile(r"\b(basic|simple|standard|user[-\s]*friendly|features?)\b", re.IGNORECASE),
        )
        if vague_feat:
            items.append(
                RequirementItem(
                    id="feature-unclear-1",
                    dimension="Core Features",
                    label="Core functionality",
                    value="Quality adjectives mentioned without concrete feature specifications",
                    status="Unclear",
                    display_status="Unclear / To be confirmed",
                    quote=vague_feat,
                )
            )
        else:
            items.append(
                RequirementItem(
                    id="feature-missing",
                    dimension="Core Features",
                    label="Core functionality",
                    value="No specific features or integrations mentioned",
                    status="Missing",
                    display_status="Missing",
                )
            )

    return items


def _extract_content_assets(sentences: List[str]) -> List[RequirementItem]:
    specific_provider = re.compile(
        r"\b(we(?:'ll| will)\s+(?:provide|send|share|supply)\s+(?:the\s+)?(?:copy|text|content|images?|photos?|logo|assets|branding)|"
        r"i(?:'ll| will)\s+(?:provide|send|share|supply)\s+(?:the\s+)?(?:copy|text|content|images?|photos?|logo|assets|branding)|"
        r"(?:logo|photos?|images?|copy|content)\s+(?:is|are)\s+ready|"
        r"you\s+(?:write|create|source|provide)\s+(?:the\s+)?(?:copy|text|content|images?|photos?|logo))\b",
        re.IGNORECASE,
    )
    unclear_assets = re.compile(
        r"\b(content|copy|text|photos?|images?|logo|branding|assets|pictures?)\b",
        re.IGNORECASE,
    )

    s_conf = _find_matching_sentence(sentences, specific_provider)
    if s_conf:
        return [
            RequirementItem(
                id="assets-1",
                dimension="Content & Assets Provider",
                label="Content & media ownership",
                value="Content/asset responsibility stated in request",
                status="Confirmed",
                display_status="Confirmed",
                quote=s_conf,
            )
        ]

    s_unc = _find_matching_sentence(sentences, unclear_assets)
    if s_unc:
        return [
            RequirementItem(
                id="assets-1",
                dimension="Content & Assets Provider",
                label="Content & media ownership",
                value="Assets referenced, but ownership/readiness is not specified",
                status="Unclear",
                display_status="Unclear / To be confirmed",
                quote=s_unc,
            )
        ]

    return [
        RequirementItem(
            id="assets-missing",
            dimension="Content & Assets Provider",
            label="Content & media ownership",
            value="Not specified who provides text copy, logo, brand colors, and photos",
            status="Missing",
            display_status="Missing",
        )
    ]


def _extract_timeline(sentences: List[str]) -> List[RequirementItem]:
    concrete_date = re.compile(
        r"\b(by\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s*\d{4})?|"
        r"by\s+\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|"
        r"in\s+\d+\s*(?:days?|weeks?|months?)|"
        r"within\s+\d+\s*(?:days?|weeks?|months?)|"
        r"deadline\s*(?:is|:)\s*[^.,;]+|"
        r"launch\s+(?:on|by)\s+[^.,;]+|"
        r"next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month))\b",
        re.IGNORECASE,
    )
    vague_time = re.compile(
        r"\b(asap|quickly|fast|jaldi|urgent(?:ly)?|soon|right\s+away|rush)\b",
        re.IGNORECASE,
    )

    s_conf = _find_matching_sentence(sentences, concrete_date)
    if s_conf:
        match = concrete_date.search(s_conf)
        return [
            RequirementItem(
                id="timeline-1",
                dimension="Deadline / Timeline",
                label="Target delivery date",
                value=f"Timeline stated: {match.group(0)}" if match else "Concrete timeline mentioned",
                status="Confirmed",
                display_status="Confirmed",
                quote=s_conf,
            )
        ]

    s_unc = _find_matching_sentence(sentences, vague_time)
    if s_unc:
        match = vague_time.search(s_unc)
        term = match.group(0) if match else "urgency"
        return [
            RequirementItem(
                id="timeline-1",
                dimension="Deadline / Timeline",
                label="Target delivery date",
                value=f"Urgency indicated ('{term}') with no concrete calendar date",
                status="Unclear",
                display_status="Unclear / To be confirmed",
                quote=s_unc,
            )
        ]

    return [
        RequirementItem(
            id="timeline-missing",
            dimension="Deadline / Timeline",
            label="Target delivery date",
            value="No launch date, deadline, or milestone schedule provided",
            status="Missing",
            display_status="Missing",
        )
    ]


def _extract_budget(sentences: List[str]) -> List[RequirementItem]:
    concrete_budget = re.compile(
        r"(?:(?:\$|₹|€|£)\s*\d[\d,]*(?:\s*[-–to]+\s*(?:\$|₹|€|£)?\s*\d[\d,]*)?(?:\s*[kK])?|"
        r"\b\d[\d,]*(?:\s*[-–to]+\s*\d[\d,]*)?\s*(?:usd|inr|rs\.?|rupees?|dollars?|eur|gbp|k)\b)",
        re.IGNORECASE,
    )
    vague_budget = re.compile(
        r"\b(budget|affordable|cheap|low[-\s]*cost|cost[-\s]*effective|reasonable\s+price|pocket[-\s]*friendly|economical)\b",
        re.IGNORECASE,
    )

    s_conf = _find_matching_sentence(sentences, concrete_budget)
    if s_conf:
        match = concrete_budget.search(s_conf)
        return [
            RequirementItem(
                id="budget-1",
                dimension="Budget / Constraints",
                label="Budget range",
                value=f"Budget stated: {match.group(0)}" if match else "Numeric budget mentioned",
                status="Confirmed",
                display_status="Confirmed",
                quote=s_conf,
            )
        ]

    s_unc = _find_matching_sentence(sentences, vague_budget)
    if s_unc:
        return [
            RequirementItem(
                id="budget-1",
                dimension="Budget / Constraints",
                label="Budget range",
                value="Cost sensitivity mentioned without a numeric budget ceiling",
                status="Unclear",
                display_status="Unclear / To be confirmed",
                quote=s_unc,
            )
        ]

    return [
        RequirementItem(
            id="budget-missing",
            dimension="Budget / Constraints",
            label="Budget range & constraints",
            value="No budget range, hosting constraint, or tech preference specified",
            status="Missing",
            display_status="Missing",
        )
    ]


def _extract_definition_of_done(sentences: List[str]) -> List[RequirementItem]:
    concrete_dod = re.compile(
        r"\b(deploy(?:ed|ment)?|live\s+on|domain|hosting|handoff|handover|source\s+code|"
        r"approval|sign[-\s]*off|acceptance\s+criteria|revisions?|testing|qa|ssl|analytics\s+verified)\b",
        re.IGNORECASE,
    )
    vague_dod = re.compile(
        r"\b(modern|clean|nice|user[-\s]*friendly|scalable|professional|polished)\b",
        re.IGNORECASE,
    )

    s_conf = _find_matching_sentence(sentences, concrete_dod)
    if s_conf:
        return [
            RequirementItem(
                id="dod-1",
                dimension="Definition of Done",
                label="Acceptance & launch criteria",
                value="Launch/handoff expectation mentioned",
                status="Confirmed",
                display_status="Confirmed",
                quote=s_conf,
            )
        ]

    s_unc = _find_matching_sentence(sentences, vague_dod)
    if s_unc:
        return [
            RequirementItem(
                id="dod-1",
                dimension="Definition of Done",
                label="Acceptance & launch criteria",
                value="Only subjective quality adjectives given; no measurable sign-off criteria",
                status="Unclear",
                display_status="Unclear / To be confirmed",
                quote=s_unc,
            )
        ]

    return [
        RequirementItem(
            id="dod-missing",
            dimension="Definition of Done",
            label="Acceptance & launch criteria",
            value="No definition of done, deployment target, or sign-off criteria provided",
            status="Missing",
            display_status="Missing",
        )
    ]


def build_brief(items: List[RequirementItem]) -> List[BriefField]:
    """
    Build the editable Project Brief using ONLY Confirmed quote-verified details.
    Every unresolved/missing item is explicitly marked 'To be confirmed'.
    """
    brief: List[BriefField] = []
    for idx, dim in enumerate(CORE_DIMENSIONS, start=1):
        dim_items = [i for i in items if i.dimension == dim]
        confirmed = [i for i in dim_items if i.status == "Confirmed" and i.verified]
        unclear = [i for i in dim_items if i.status == "Unclear"]

        if confirmed and not unclear:
            value = "; ".join(i.value for i in confirmed)
            quote = confirmed[0].quote
            status: DisplayStatusLiteral = "Confirmed"
        elif confirmed and unclear:
            confirmed_part = "; ".join(i.value for i in confirmed)
            value = f"{confirmed_part} (Remaining details: To be confirmed)"
            quote = confirmed[0].quote
            status = "Unclear / To be confirmed"
        elif unclear:
            value = "To be confirmed"
            quote = unclear[0].quote
            status = "Unclear / To be confirmed"
        else:
            value = "To be confirmed"
            quote = None
            status = "Missing"

        brief.append(
            BriefField(
                id=f"brief-{idx}",
                dimension=dim,
                label=dim,
                value=value,
                status=status,
                quote=quote,
            )
        )
    return brief


def build_checklist(items: List[RequirementItem]) -> List[ChecklistItem]:
    """
    Build the editable Deliverables Checklist grounded strictly in verified items.
    """
    checklist: List[ChecklistItem] = []
    counter = 1

    for item in items:
        if item.status == "Confirmed" and item.verified:
            checklist.append(
                ChecklistItem(
                    id=f"chk-{counter}",
                    dimension=item.dimension,
                    task=item.value,
                    status="Confirmed",
                    checked=False,
                    quote=item.quote,
                )
            )
        else:
            checklist.append(
                ChecklistItem(
                    id=f"chk-{counter}",
                    dimension=item.dimension,
                    task=f"{item.label}: To be confirmed",
                    status=item.display_status,
                    checked=False,
                    quote=item.quote,
                )
            )
        counter += 1

    return checklist


def build_questions(items: List[RequirementItem], vague_flags: List[VagueFlag]) -> List[ClientQuestion]:
    """
    Generate a concise, prioritized (High / Medium) list of client questions
    grounded in missing/unclear dimensions and flagged vague terms.
    """
    templates: dict[str, tuple[PriorityLiteral, str, str]] = {
        "Scope / Pages": (
            "High",
            "Which exact pages or screens should be included in v1 (e.g., Home, Menu/Services, About, Contact)?",
            "Scope boundaries prevent unpaid feature creep during delivery.",
        ),
        "Deadline / Timeline": (
            "High",
            "What is your exact target launch date (calendar date) and are there any hard milestones?",
            "Unbounded urgency terms like 'ASAP' cannot be scheduled reliably.",
        ),
        "Budget / Constraints": (
            "High",
            "What is your approved budget range, and do you have preferred hosting, domain, or tech constraints?",
            "Budget directly determines solution complexity and phase-1 scope.",
        ),
        "Core Features": (
            "High",
            "For the core features, what exact user actions are required (e.g., form email destination, spam protection, ordering)?",
            "Concrete feature behaviors remove ambiguity before development starts.",
        ),
        "Content & Assets Provider": (
            "Medium",
            "Who will provide the final text copy, logo, brand colors, and photos—and when will they be ready?",
            "Late client content is the most common cause of website launch delays.",
        ),
        "Definition of Done": (
            "Medium",
            "How will we confirm the project is complete (e.g., mobile responsiveness check, live deployment, number of revision rounds)?",
            "Clear sign-off criteria ensure a smooth handoff and final approval.",
        ),
    }

    questions: List[ClientQuestion] = []
    asked_dims: set[str] = set()
    counter = 1

    # Add questions for Missing or Unclear dimensions in priority order
    priority_order = [
        "Deadline / Timeline",
        "Budget / Constraints",
        "Scope / Pages",
        "Core Features",
        "Content & Assets Provider",
        "Definition of Done",
    ]

    for dim in priority_order:
        dim_items = [i for i in items if i.dimension == dim]
        needs_question = any(i.status in ("Missing", "Unclear") for i in dim_items)
        if needs_question and dim not in asked_dims:
            priority, q_text, reason = templates[dim]
            questions.append(
                ClientQuestion(
                    id=f"q-{counter}",
                    dimension=dim,
                    priority=priority,
                    question=q_text,
                    reason=reason,
                )
            )
            asked_dims.add(dim)
            counter += 1

    # Add one concise visual-direction question if subjective style terms were flagged
    style_terms = [
        f.term for f in vague_flags if f.term.lower() in {"modern", "clean", "nice", "simple", "user-friendly"}
    ]
    if style_terms:
        unique_terms = list(dict.fromkeys(t.lower() for t in style_terms))
        quoted = ", ".join(f'"{t}"' for t in unique_terms[:4])
        questions.append(
            ClientQuestion(
                id=f"q-{counter}",
                dimension="Design Direction",
                priority="Medium",
                question=f"You described the look as {quoted}—can you share 2-3 reference websites you like so we align on visual style?",
                reason="Subjective design adjectives mean different things to different people.",
            )
        )

    # Ensure High priority items appear first
    questions.sort(key=lambda q: 0 if q.priority == "High" else 1)
    return questions


def run_deterministic_analysis(raw_text: str) -> AnalysisResponse:
    """
    Main analysis pipeline.
    NOTE: Swap or augment the `_extract_*` calls with an LLM provider adapter
    in the future while keeping `enforce_quote_grounding` strictly in the loop.
    """
    cleaned_input = raw_text.strip()
    sentences = split_sentences(cleaned_input)

    raw_items: List[RequirementItem] = []
    raw_items.extend(_extract_pages(sentences))
    raw_items.extend(_extract_features(sentences))
    raw_items.extend(_extract_content_assets(sentences))
    raw_items.extend(_extract_timeline(sentences))
    raw_items.extend(_extract_budget(sentences))
    raw_items.extend(_extract_definition_of_done(sentences))

    # Deterministic Quote Verification Validator runs on EVERY item.
    verified_items = [enforce_quote_grounding(item, cleaned_input) for item in raw_items]
    vague_flags = detect_vague_terms(cleaned_input)
    brief = build_brief(verified_items)
    checklist = build_checklist(verified_items)
    questions = build_questions(verified_items, vague_flags)

    summary = {
        "confirmed": sum(1 for i in verified_items if i.status == "Confirmed"),
        "unclear": sum(1 for i in verified_items if i.status == "Unclear"),
        "missing": sum(1 for i in verified_items if i.status == "Missing"),
        "vague_terms": len(vague_flags),
        "questions": len(questions),
        "verified_quotes": sum(1 for i in verified_items if i.verified),
    }

    return AnalysisResponse(
        original_text=cleaned_input,
        engine="deterministic-rules-v1",
        items=verified_items,
        vague_flags=vague_flags,
        brief=brief,
        checklist=checklist,
        questions=questions,
        summary=summary,
    )


# ---------------------------------------------------------------------------
# FastAPI App Initialization
# ---------------------------------------------------------------------------

app = FastAPI(
    title="BriefReady API",
    description="Zero-assumption client request analyzer by VitalSpark (Yuvraj Prafulla Mahajan)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "BriefReady API",
        "team": "VitalSpark",
        "engine": "deterministic-rules-v1",
    }


@app.post("/api/analyze", response_model=AnalysisResponse)
def analyze_request(payload: AnalyzeRequest) -> AnalysisResponse:
    if not payload.text or not payload.text.strip():
        raise HTTPException(status_code=400, detail="Project request text cannot be empty.")
    return run_deterministic_analysis(payload.text)
