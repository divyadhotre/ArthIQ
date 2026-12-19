"""Deterministic, seeded synthetic Indian personal-finance dataset generator.

Used strictly for reproducible ML training and honest offline holdout evaluation.
Never mixed with user financial ledgers or production transaction tables.
"""

from __future__ import annotations

import hashlib
import json
import random
from dataclasses import dataclass
from decimal import Decimal

# Each tuple: (category_slug, tx_type, amount_range_inr, merchant_label, narration_templates)
SYNTHETIC_CATEGORY_SPECS: tuple[tuple[str, str, tuple[int, int], str, tuple[str, ...]], ...] = (
    (
        "salary-income",
        "income",
        (18000, 145000),
        "Employer Payroll",
        (
            "NEFT CR SALARY {m} TECH SYSTEMS PVT LTD",
            "ACH CREDIT PAYROLL MONTHLY SALARY",
            "STIPEND RESEARCH INTERNSHIP NEFT CR",
            "IMPS CR {m} CORP SAL TRANSFER",
        ),
    ),
    (
        "allowance-family",
        "income",
        (2500, 25000),
        "Family Transfer",
        (
            "UPI CR FAMILY ALLOWANCE PARENTS SUPPORT",
            "IMPS CR HOME REMITTANCE POCKET MONEY",
            "UPI/CR/PARENTS/MONTHLY HOSTEL ALLOWANCE",
            "NEFT CR FATHER TRANSFER EDUCATION SUPPORT",
        ),
    ),
    (
        "freelance-other-income",
        "income",
        (1500, 45000),
        "Client Invoice",
        (
            "NEFT CR CONSULTING FEE PROJECT INV",
            "UPI CR FREELANCE DESIGN PAYMENT",
            "IMPS CR TUTORING SESSION FEE",
            "RAZORPAYX PAYOUT FREELANCE MILESTONE",
        ),
    ),
    (
        "rent-utilities",
        "expense",
        (450, 28000),
        "Rent & Utilities",
        (
            "UPI DR PG RENT HOSTEL ROOM {m}",
            "NEFT HOUSE RENT LANDLORD MONTHLY",
            "UPI/DR/BESCOM ELECTRICITY BILL PAYMENT",
            "AIRTEL FIBRE BROADBAND WIFI BILL",
            "JIO POSTPAID RECHARGE TELECOM BILL",
            "MSEDCL POWER UTILITY BILL ONLINE",
            "MAINTENANCE WATER SOCIETY CHARGES",
        ),
    ),
    (
        "groceries-mess",
        "expense",
        (120, 4500),
        "Groceries & Mess",
        (
            "UPI/DR/BLINKIT/GROCERIES ORDER",
            "ZEPTO INSTANT GROCERY DELIVERY",
            "BIGBASKET DAILY VEGETABLES MILK",
            "DMART AVENUE SUPERMARTS RETAIL",
            "HOSTEL MESS MONTHLY CANTEEN DUES",
            "SWIGGY INSTAMART HOUSEHOLD GROCERIES",
            "KIRANA SUPERMARKET LOCAL RATION",
        ),
    ),
    (
        "dining-delivery",
        "expense",
        (80, 2400),
        "Dining & Delivery",
        (
            "UPI/DR/SWIGGY/FOOD DELIVERY ORDER",
            "ZOMATO ONLINE FOOD ORDER PAY",
            "SWGY RESTAURANT DINNER BILL",
            "CHAI POINT CAFE COFFEE SNACKS",
            "STARBUCKS POS PURCHASE BENGALURU",
            "COLLEGE CANTEEN TIFFIN LUNCH",
            "HALDIRAM FAMILY DINING RESTAURANT",
        ),
    ),
    (
        "transit-fuel",
        "expense",
        (35, 3800),
        "Transit & Fuel",
        (
            "UBER INDIA TRIP AUTO CAB RIDE",
            "OLA CABS ANI TECHNOLOGIES RIDE",
            "DMRC DELHI METRO SMART CARD TOPUP",
            "BMRCL NAMMA METRO PASS RECHARGE",
            "IRCTC INDIAN RAILWAY TICKET BOOKING",
            "HPCL PETROL PUMP FUEL STATION",
            "FASTAG HIGHWAY TOLL RECHARGE",
        ),
    ),
    (
        "education-fees",
        "expense",
        (500, 35000),
        "Education & EMI",
        (
            "COLLEGE SEMESTER TUITION FEE NEFT",
            "EXAMINATION REGISTRATION UNIVERSITY FEE",
            "COURSERA UDEMY COURSE ENROLMENT",
            "EDUCATION LOAN MONTHLY EMI ACH DR",
            "TEXTBOOKS STATIONERY CAMPUS STORE",
        ),
    ),
    (
        "healthcare-medical",
        "expense",
        (150, 8500),
        "Healthcare & Pharmacy",
        (
            "APOLLO PHARMACY MEDICINES BILL",
            "PHARMEASY ONLINE MEDICINE ORDER",
            "TATA 1MG LAB DIAGNOSTICS TEST",
            "MANIPAL HOSPITAL OPD CONSULTATION",
            "MEDPLUS CHEMIST PRESCRIPTION PAY",
        ),
    ),
    (
        "subscriptions-digital",
        "expense",
        (99, 1999),
        "Digital Subscriptions",
        (
            "NETFLIX INDIA MONTHLY PLAN SI",
            "SPOTIFY PREMIUM AUTO DEBIT",
            "APPLE SERVICES ICLOUD STORAGE",
            "GOOGLE ONE CLOUD SUBSCRIPTION",
            "YOUTUBE PREMIUM MEMBERSHIP",
            "AMAZON PRIME DIGITAL RENEWAL",
        ),
    ),
    (
        "shopping-personal",
        "expense",
        (250, 12000),
        "Retail & Personal",
        (
            "AMZN INDIA MARKETPLACE ORDER",
            "FLIPKART INTERNET RETAIL PAY",
            "MYNTRA FASHION APPAREL ORDER",
            "CROMA ELECTRONICS ACCESSORY",
            "DECATHLON SPORTS APPAREL STORE",
            "NYKAA PERSONAL CARE ONLINE",
        ),
    ),
)

_CITIES = ("MUMBAI", "BENGALURU", "DELHI", "PUNE", "HYDERABAD", "CHENNAI")


@dataclass(frozen=True)
class SyntheticTransactionRecord:
    """Labeled synthetic transaction sample for training and holdout evaluation."""

    description: str
    merchant_name: str
    transaction_type: str
    amount: Decimal
    category_slug: str


def generate_synthetic_ledger_dataset(
    *,
    samples_per_category: int = 45,
    seed: int = 20261218,
) -> tuple[list[SyntheticTransactionRecord], str]:
    """Generate a reproducible stratified dataset and its SHA-256 manifest hash."""
    rng = random.Random(seed)
    records: list[SyntheticTransactionRecord] = []

    for cat_slug, tx_type, (
        min_amt,
        max_amt,
    ), merchant, templates in SYNTHETIC_CATEGORY_SPECS:
        for idx in range(samples_per_category):
            tpl = templates[idx % len(templates)]
            city = _CITIES[(idx + rng.randint(0, 5)) % len(_CITIES)]
            ref_num = rng.randint(100000, 999999)
            desc = tpl.format(m=city)
            # Inject realistic Indian banking suffixes on half of records
            if idx % 3 == 0:
                desc = (
                    f"UPI/DR/{ref_num}/{desc}" if tx_type == "expense" else f"NEFT/{ref_num}/{desc}"
                )
            elif idx % 3 == 1:
                desc = f"{desc} REF {ref_num}"
            amt_val = rng.randint(min_amt, max_amt)
            records.append(
                SyntheticTransactionRecord(
                    description=desc,
                    merchant_name=merchant if idx % 2 == 0 else "",
                    transaction_type=tx_type,
                    amount=Decimal(f"{amt_val}.00"),
                    category_slug=cat_slug,
                )
            )

    rng.shuffle(records)
    canonical_payload = json.dumps(
        [
            {
                "d": r.description,
                "m": r.merchant_name,
                "t": r.transaction_type,
                "a": str(r.amount),
                "c": r.category_slug,
            }
            for r in records
        ],
        sort_keys=True,
    )
    dataset_hash = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()
    return records, dataset_hash
