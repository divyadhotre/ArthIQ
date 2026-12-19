"""Financial narration preprocessing and canonical text cleaning for Indian workflows."""

from __future__ import annotations

import re

# Known Indian payment/banking noise tokens that carry no merchant identity.
_NOISE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(UPI|IMPS|NEFT|RTGS|POS|ATM|ACH|ECS|NACH|SI|BIL|INB)\b", re.IGNORECASE),
    re.compile(
        r"\b(DR|CR|DEBIT|CREDIT|TXN|TRF|TRANSFER|PAYMENT|PAY|PURCHASE|WDL)\b",
        re.IGNORECASE,
    ),
    re.compile(r"@[a-z0-9._-]+", re.IGNORECASE),  # UPI VPA handles e.g. @okaxis, @ybl
    re.compile(r"\b(?:UTR|RRN|REF|TXNID|ORD|INV)[:/\-\s]*[A-Z0-9]+\b", re.IGNORECASE),
    re.compile(r"\b[A-Z]{2,5}\d{4,}\b"),  # Alphanumeric reference codes e.g. HDFC0019283
    re.compile(r"\b\d{4,}\b"),  # Long reference/phone numbers >= 4 digits
    re.compile(r"\b(XX+\d+|\*{2,}\d+)\b", re.IGNORECASE),  # Masked card digits XX1234
    re.compile(
        r"\b(PVT\s*LTD|PRIVATE\s*LIMITED|LTD|LIMITED|LLP|INDIA|ONLINE|BANGALORE|BENGALURU|MUMBAI|DELHI|HYDERABAD|CHENNAI|PUNE)\b",
        re.IGNORECASE,
    ),
)

_ABBREVIATION_EXPANSIONS: dict[str, str] = {
    "amzn": "amazon",
    "swgy": "swiggy",
    "zmt": "zomato",
    "blkt": "blinkit",
    "bb": "bigbasket",
    "dmrc": "delhi metro",
    "bmrcl": "bangalore metro",
    "mmrc": "mumbai metro",
    "irctc": "irctc railway",
    "bescom": "bescom electricity",
    "msedcl": "msedcl electricity",
    "tneb": "tneb electricity",
    "jio": "jio telecom",
    "airtel": "airtel telecom",
    "nflx": "netflix",
    "yt": "youtube",
    "sal": "salary",
    "edu": "education",
    "hosp": "hospital",
    "med": "medical",
    "pharm": "pharmacy",
}


def clean_narration(raw_text: str) -> str:
    """Normalize raw UPI/bank narration while stripping refs and retaining merchant signal."""
    text = (raw_text or "").strip()
    if not text:
        return ""

    # Split common bank delimiters (`/` `*` `|` `_` `-`) into spaces cleanly
    text = re.sub(r"[/*|_\\]+", " ", text)
    text = re.sub(r"(?<!\w)-(?!\w)|-(?=\d)|\b-\b", " ", text)

    for pattern in _NOISE_PATTERNS:
        text = pattern.sub(" ", text)

    # Remove standalone short numbers (like Rs 450 inside description) & punctuation
    text = re.sub(r"[^a-zA-Z0-9\s]", " ", text)
    tokens: list[str] = []
    for raw_tok in text.lower().split():
        if raw_tok.isdigit():
            continue
        expanded = _ABBREVIATION_EXPANSIONS.get(raw_tok, raw_tok)
        for sub_tok in expanded.split():
            if len(sub_tok) >= 2 and not sub_tok.isdigit():
                tokens.append(sub_tok)

    return " ".join(tokens)


def normalize_merchant_key(raw_name: str) -> str:
    """Produce a compact canonical lowercase key for merchant matching and grouping."""
    cleaned = clean_narration(raw_name)
    if not cleaned:
        return ""
    tokens = [tok for tok in cleaned.split() if tok not in {"store", "mart", "pay", "services"}]
    return " ".join(tokens[:4]) if tokens else cleaned
