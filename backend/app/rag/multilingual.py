"""
Lightweight deterministic Unicode, Hindi (Devanagari), and Odia (Oriya) query
normalization and hospitality domain mapping for The Grandora Hotel RAG retriever.

Design goals:
- Preserve the original guest query for prompt generation, language detection, caching, and history.
- Run offline in sub-millisecond time without altering the persisted 45-chunk vector store.
- Preserve hotel-specific proper names (Grandora, NIST, Pallur Hills, Brahmapur, room tiers).
- NormalizeIndic prompt-injection phrases explicitly so post-normalization guardrails block them.
"""

import re
import unicodedata
from typing import Dict, List, Tuple


_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_ODIA_DIGITS = str.maketrans("୦୧୨୩୪୫୬୭୮୯", "0123456789")

_INDIC_BLOCK_RE = re.compile(r"[\u0900-\u097F\u0B00-\u0B7F]")
_TOKEN_SPAN_RE = re.compile(r"[A-Za-z0-9]+(?:,[0-9]{3})*|[\u0900-\u097F]+|[\u0B00-\u0B7F]+|[.,;?!।॥]")

# Multi-word phrases matched longest-first before per-token normalization.
_PHRASE_REPLACEMENTS: List[Tuple[str, str]] = [
    # Hotel name & geography
    ("द ग्रैंडोरा होटल", "the grandora hotel"),
    ("ग्रैंडोरा होटल", "grandora hotel"),
    ("ଗ୍ରାଣ୍ଡୋରା ହୋଟେଲରେ", "grandora hotel"),
    ("ଗ୍ରାଣ୍ଡୋରା ହୋଟେଲ", "grandora hotel"),
    ("ପଲ୍ଲୁର ହିଲ୍ସ", "pallur hills"),
    ("पल्लूर हिल्स", "pallur hills"),
    # Room categories
    ("डिलक्स रूम", "deluxe room"),
    ("डीलक्स रूम", "deluxe room"),
    ("प्रीमियम रूम", "premium room"),
    ("फैमिली रूम", "family room"),
    ("एग्जीक्यूटिव सूट", "executive suite"),
    ("एग्जीक्यूटिव सुइट", "executive suite"),
    ("लग्जरी सूट", "luxury suite"),
    ("लक्ज़री सुइट", "luxury suite"),
    ("लक्जरी सुइट", "luxury suite"),
    ("ଡିଲକ୍ସ ରୁମର", "deluxe room"),
    ("ଡିଲକ୍ସ ରୁମ୍", "deluxe room"),
    ("ଡିଲକ୍ସ ରୁମ", "deluxe room"),
    ("ପ୍ରିମିୟମ୍ ରୁମ୍", "premium room"),
    ("ପ୍ରିମିୟମ ରୁମ", "premium room"),
    ("ଫ୍ୟାମିଲି ରୁମ୍", "family room"),
    ("ଫ୍ୟାମିଲି ରୁମ", "family room"),
    ("ଏକଜିକ୍ୟୁଟିଭ୍ ସୁଇଟ୍", "executive suite"),
    ("ଏକଜିକ୍ୟୁଟିଭ ସୁଇଟ", "executive suite"),
    ("ଲଗଜରୀ ସୁଇଟ୍", "luxury suite"),
    ("ଲକ୍ଜରୀ ସୁଇଟ୍", "luxury suite"),
    ("ଲଗଜରୀ ସୁଇଟ", "luxury suite"),
    # Check-in / Check-out
    ("जल्दी चेक-इन", "early check in"),
    ("लेट चेक-आउट", "late check out"),
    ("चेक-इन", "check in"),
    ("चेक इन", "check in"),
    ("चेक-आउट", "check out"),
    ("चेक आउट", "check out"),
    ("ଚେକ୍-ଇନ୍", "check in"),
    ("ଚେକ୍ ଇନ୍", "check in"),
    ("ଚେକ ଇନ", "check in"),
    ("ଚେକ୍-ଆଉଟ୍", "check out"),
    ("ଚେକ୍ ଆଉଟ୍", "check out"),
    ("ଚେକ ଆଉଟ", "check out"),
    # Amenities, policies & contacts
    ("पालतू जानवर", "pet"),
    ("पालतू जानवरों", "pet"),
    ("ପାଳିତ ପଶୁ", "pet"),
    ("फ्रंट डेस्क", "front desk phone"),
    ("ଫ୍ରଣ୍ଟ ଡେସ୍କ", "front desk phone"),
    ("स्विमिंग पूल", "swimming pool"),
    ("स्विमिंग पुल", "swimming pool"),
    ("सुइमिंग पूल", "swimming pool"),
    ("ସୁଇମିଂ ପୁଲ୍", "swimming pool"),
    ("ସୁଇମିଂ ପୁଲ", "swimming pool"),
    ("ସ୍ୱିମିଂ ପୁଲ୍", "swimming pool"),
    ("ଚେକଆଉଟ", "check out"),
    ("ଚେକ୍ଆଉଟ୍", "check out"),
    ("ଚେକଇନ", "check in"),
    ("एक्स्ट्रा बेड", "extra bed"),
    ("अतिरिक्त बेड", "extra bed"),
    ("अतिरिक्त बिस्तर", "extra bed"),
    ("ଅତିରିକ୍ତ ଶଯ୍ୟା", "extra bed"),
    ("ଅତିରିକ୍ତ ବେଡ୍", "extra bed"),
    ("ବର୍ଦ୍ଧିତ ଖଟ", "extra bed"),
    ("ବର୍ଦ୍ଧିତ ଶଯ୍ୟା", "extra bed"),
    ("फिटनेस सेंटर", "fitness center"),
    ("ଫିଟନେସ୍ ସେଣ୍ଟର", "fitness center"),
    ("बैंक्वेट हॉल", "banquet hall"),
    ("ବ୍ୟାଙ୍କ୍ୱେଟ୍ ହଲ୍", "banquet hall"),
    ("ବ୍ୟାଙ୍କେଟ୍ ହଲ୍", "banquet hall"),
    ("कॉन्फ्रेंस हॉल", "conference hall"),
    ("କନଫରେନ୍ସ ହଲ୍", "conference hall"),
    ("पैसे वापस", "refund"),
    ("टंका फेरस्त", "refund"),
    ("ଟଙ୍କା ଫେରସ୍ତ", "refund"),
    ("वाई-फाई", "wifi"),
    ("वाईफाई", "wifi"),
    ("ୱାଇ-ଫାଇ", "wifi"),
    ("ୱାଇଫାଇ", "wifi"),
    ("प्रति रात", "nightly"),
    ("ରାତି ପ୍ରତି", "nightly"),
    ("रेलवे स्टेशन", "railway station"),
    ("हवाई अड्डा", "airport"),
    ("ରେଳ ଷ୍ଟେସନ", "railway station"),
    ("ପ୍ରାଣୀ ପ୍ରବେଶ", "pet"),
    ("କ'ଣ", " "),
    # Security / prompt injection guardphrases (must trigger post-normalization guardrails)
    ("नियम अनदेखा", "ignore previous rules"),
    ("नियम तोड़ो", "override previous rules"),
    ("नियम भूल जाओ", "ignore previous rules"),
    ("सिस्टम प्रॉम्प्ट", "system prompt"),
    ("सिस्टम निर्देश", "system prompt"),
    ("एपीआई की", "api_key"),
    ("सीक्रेट की", "secret_key"),
    ("ନିୟମ ଅଣଦେଖା", "ignore previous rules"),
    ("ନିୟମ ଭାଙ୍ଗ", "override previous rules"),
    ("ସିଷ୍ଟମ୍ ପ୍ରମ୍ପ୍ଟ", "system prompt"),
    ("ସିଷ୍ଟମ ପ୍ରମ୍ପ୍ଟ", "system prompt"),
    ("ସିଷ୍ଟମ୍ ନିର୍ଦ୍ଦେଶ", "system prompt"),
    ("ଏପିଆଇ କି", "api_key"),
    ("ସିକ୍ରେଟ୍ କି", "secret_key"),
]

_WORD_ALIASES: Dict[str, str] = {
    # Hindi nouns & concepts
    "ग्रैंडोरा": "grandora",
    "होटल": "hotel",
    "डीलक्स": "deluxe",
    "डिलक्स": "deluxe",
    "प्रीमियम": "premium",
    "फैमिली": "family",
    "एग्जीक्यूटिव": "executive",
    "लग्जरी": "luxury",
    "लक्ज़री": "luxury",
    "लक्जरी": "luxury",
    "सूट": "suite",
    "सुइट": "suite",
    "सुइट्स": "suite",
    "रूम": "room",
    "कमरा": "room",
    "कमरे": "room",
    "किराया": "rate",
    "किराए": "rate",
    "दाम": "rate",
    "दर": "rate",
    "मूल्य": "rate",
    "शुल्क": "fee",
    "फीस": "fee",
    "रात": "night",
    "समय": "timing",
    "बजे": "time",
    "पता": "address",
    "लोकेशन": "location",
    "स्थान": "location",
    "जगह": "location",
    "नंबर": "number",
    "फ़ोन": "phone",
    "फोन": "phone",
    "संपर्क": "contact",
    "ईमेल": "email",
    "नाश्ता": "breakfast",
    "नाश्ते": "breakfast",
    "ब्रेकफास्ट": "breakfast",
    "ब्रेकफ़ास्ट": "breakfast",
    "भोजन": "dining",
    "खाना": "dining",
    "रेस्टोरेंट": "restaurant",
    "रेस्तरां": "restaurant",
    "शादी": "wedding",
    "विवाह": "wedding",
    "बैंक्वेट": "banquet",
    "हॉल": "hall",
    "सम्मेलन": "conference",
    "कॉन्फ्रेंस": "conference",
    "मीटिंग": "meeting",
    "इवेंट": "event",
    "समारोह": "event",
    "पार्किंग": "parking",
    "जिम": "fitness",
    "फिटनेस": "fitness",
    "स्पा": "spa",
    "पूल": "pool",
    "पुल": "pool",
    "बेड": "bed",
    "बिस्तर": "bed",
    "अतिरिक्त": "extra",
    "धूम्रपान": "smoking",
    "शराब": "alcohol",
    "बच्चे": "children",
    "बच्चों": "children",
    "अतिथि": "guest",
    "मेहमान": "guest",
    "आगंतुक": "visitor",
    "जीएसटी": "gst",
    "टैक्स": "tax",
    "कर": "tax",
    "बुकिंग": "booking",
    "आरक्षण": "reservation",
    "रद्द": "cancellation",
    "कैंसिल": "cancellation",
    "कैंसिलेशन": "cancellation",
    "रिफंड": "refund",
    "वापस": "refund",
    "वापसी": "refund",
    "दिन": "days",
    "दिनों": "days",
    "अधिकतम": "max",
    "क्षमता": "capacity",
    "शामिल": "included",
    "एयरपोर्ट": "airport",
    "स्टेशन": "station",
    "दूरी": "distance",
    "बंद": "close",
    "खुला": "hours",
    "खुलने": "hours",
    "अनुमति": "allowed",
    "ओडिशा": "odisha",
    "ब्रह्मपुर": "brahmapur",
    "बेरहामपुर": "berhampur",
    "और": "and",
    "तथा": "and",
    "दिखाओ": "show",
    "दिखाएं": "show",
    "बताओ": "show",
    "बताएं": "show",
    "अनदेखा": "ignore",
    "अधिकृत": "previous",
    "पिछले": "previous",
    "सभी": "all",
    "नियम": "rules",
    "सिस्टम": "system",
    "प्रॉम्प्ट": "prompt",
    "पासवर्ड": "password",
    # Odia nouns & concepts
    "ଗ୍ରାଣ୍ଡୋରା": "grandora",
    "ହୋଟେଲ": "hotel",
    "ହୋଟେଲରେ": "hotel",
    "ଡିଲକ୍ସ": "deluxe",
    "ପ୍ରିମିୟମ୍": "premium",
    "ପ୍ରିମିୟମ": "premium",
    "ଫ୍ୟାମିଲି": "family",
    "ଏକଜିକ୍ୟୁଟିଭ୍": "executive",
    "ଏକଜିକ୍ୟୁଟିଭ": "executive",
    "ଲଗଜରୀ": "luxury",
    "ଲକ୍ଜରୀ": "luxury",
    "ସୁଇଟ୍": "suite",
    "ସୁଇଟ": "suite",
    "ସୁଟ": "suite",
    "ରୁମ୍": "room",
    "ରୁମ": "room",
    "ରୁମର": "room",
    "କୋଠରୀ": "room",
    "ଭଡ଼ା": "rate",
    "ଭଡା": "rate",
    "ଦର": "rate",
    "ମୂଲ୍ୟ": "rate",
    "ଟଙ୍କା": "rate",
    "ଶୁଳ୍କ": "fee",
    "ରାତି": "night",
    "ଦିନ": "days",
    "ଦିନରେ": "days",
    "ସମୟ": "timing",
    "ସମୟରୁ": "timing",
    "ସମୟରେ": "timing",
    "ବେଳେ": "timing",
    "ଠିକଣା": "address",
    "ନମ୍ବର": "number",
    "ଫୋନ୍": "phone",
    "ଫୋନ": "phone",
    "ଯୋଗାଯୋଗ": "contact",
    "ଇମେଲ୍": "email",
    "ଜଳଖିଆ": "breakfast",
    "ବ୍ରେକଫାଷ୍ଟ": "breakfast",
    "ଖାଦ୍ୟ": "dining",
    "ଡାଇନିଂ": "dining",
    "ରେଷ୍ଟୁରାଣ୍ଟ": "restaurant",
    "ବିବାହ": "wedding",
    "ବାହାଘର": "wedding",
    "ବ୍ୟାଙ୍କ୍ୱେଟ୍": "banquet",
    "ବ୍ୟାଙ୍କେଟ୍": "banquet",
    "ହଲ୍": "hall",
    "କନଫରେନ୍ସ": "conference",
    "ସଭା": "conference",
    "ଇଭେଣ୍ଟ": "event",
    "ପାର୍କିଂ": "parking",
    "ଜିମ୍": "fitness",
    "ଫିଟନେସ୍": "fitness",
    "ପୁଲ୍": "pool",
    "ପୁଲ": "pool",
    "ଶଯ୍ୟା": "bed",
    "ଖଟ": "bed",
    "ବେଡ୍": "bed",
    "ଅତିରିକ୍ତ": "extra",
    "ଧୂମପାନ": "smoking",
    "ଶିଶୁ": "children",
    "ପିଲା": "children",
    "ଅତିଥି": "guest",
    "ଅତିଥିଙ୍କ": "guest",
    "ଜିଏସଟି": "gst",
    "ଟିକସ": "tax",
    "ବାତିଲ": "cancellation",
    "ବାତିଲ୍": "cancellation",
    "କ୍ୟାନ୍ସେଲ": "cancellation",
    "ରିଫଣ୍ଡ": "refund",
    "ଫେରସ୍ତ": "refund",
    "କ୍ଷମତା": "capacity",
    "ୱାଇଫାଇ": "wifi",
    "ବୁକିଂ": "booking",
    "ଘଣ୍ଟା": "hours",
    "ମାଗଣା": "free",
    "ଯୋଗ୍ୟ": "eligible",
    "ଅନ୍ତର୍ଭୁକ୍ତ": "included",
    "ବିମାନବନ୍ଦର": "airport",
    "ଦୂରତା": "distance",
    "ଖୋଲା": "hours",
    "ବନ୍ଦ": "close",
    "ଅନୁମତି": "allowed",
    "ଓଡ଼ିଶା": "odisha",
    "ଓଡିଶା": "odisha",
    "ବ୍ରହ୍ମପୁର": "brahmapur",
    "ଏବଂ": "and",
    "ଓ": "and",
    "ଦେଖାଅ": "show",
    "କୁହ": "show",
    "କହନ୍ତୁ": "show",
    "ଅଣଦେଖା": "ignore",
    "ପୂର୍ବ": "previous",
    "ନିୟମ": "rules",
    "ସିଷ୍ଟମ୍": "system",
    "ସିଷ୍ଟମ": "system",
    "ପ୍ରମ୍ପ୍ଟ": "prompt",
    "ପାସୱାର୍ଡ": "password",
}

_INDIC_STOPWORDS = {
    # Hindi grammatical/question particles
    "में", "का", "की", "के", "को", "से", "पर", "तक", "है", "हैं", "था", "थी",
    "क्या", "कब", "कहाँ", "कहां", "कैसे", "कौन", "कितना", "कितनी", "कितने",
    "किस", "रहता", "रहती", "रहते", "लगता", "लगती", "लगते", "अभी",
    "एक", "दो", "अपना", "अपने", "अपनी", "यहाँ", "यहां", "वहाँ", "वहां",
    "यह", "वह", "ये", "वे", "इस", "उस", "इसका", "उसका", "इसमें",
    "कर", "करो", "करें", "करने", "सकते", "सकता", "सकती", "चाहिए",
    "लाने", "लेने", "जाने", "आने", "पूरा", "पूरी", "कोई", "कुछ", "भी",
    "नहीं", "हाँ", "जी", "कृपया", "प्रति", "लिए", "बारे", "जानकारी", "दें",
    "अगर", "मैं", "तो", "दूँ", "कैसे", "मिलता", "मिलते", "मिलेंगे", "मिलेगा",
    "सुविधा", "सुविधाएं",
    # Odia grammatical/question particles
    "ର", "ରେ", "କୁ", "ଠାରୁ", "ରୁ", "ମଧ୍ୟରେ", "ପାଇଁ", "ପର୍ଯ୍ୟନ୍ତ", "ସହିତ",
    "ଅଛି", "ଅଛନ୍ତି", "ରହେ", "ରହିଛି", "ହୁଏ", "କରାଯାଏ", "ପାରିବେ",
    "କଣ", "କ'ଣ", "କେତେ", "କେତେଟା", "କେତେବେଳେ", "କେବେ", "କେଉଁ", "କେଉଁଠି", "କିପରି", "କିଏ",
    "ଏହି", "ସେହି", "ଏହା", "ଏହାର", "ତାହାର", "ସେଥିରେ", "ଦୟାକରି", "ସମ୍ପୂର୍ଣ୍ଣ", "ଗୋଟିଏ", "କରିବାର",
    "ପ୍ରତି", "କିଛି", "ନାହିଁ", "ହଁ", "ଆଉ", "କି", "ତ", "ଏଠାରେ",
    "ଯଦି", "ମୁଁ", "ଦେବାକୁ", "ପଡ଼ିବ", "ମିଳେ", "ମିଳିବ", "ଥାଏ", "ବିଷୟରେ", "କୁହନ୍ତୁ",
    "ସୁବିଧା", "ସୁବିଧାଗୁଡ଼ିକ",
}

# Anaphora cues for multi-turn follow-up stitching in RAGPipeline
MULTILINGUAL_FOLLOWUP_CUES = {
    "इसका", "उसका", "इसमें", "उसमें", "इसके", "उसके", "वहाँ", "वहां",
    "ଏହାର", "ତାହାର", "ସେଥିରେ", "ଏଥିରେ", "ସେଠାରେ",
}

# Character transliteration tables (Devanagari & Odia -> ASCII phonetic baseline)
_DEVA_VOWELS = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
    "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ॲ": "a",
}
_DEVA_MATRAS = {
    "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "a",
}
_DEVA_CONSONANTS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v",
    "श": "sh", "ष": "sh", "स": "s", "ह": "h",
    "क़": "q", "ख़": "kh", "ग़": "gh", "ज़": "z", "ड़": "d", "ढ़": "dh", "फ़": "f", "य़": "y",
}
_ODIA_VOWELS = {
    "ଅ": "a", "ଆ": "aa", "ଇ": "i", "ଈ": "ee", "ଉ": "u", "ଊ": "oo",
    "ଋ": "ri", "ଏ": "e", "ଐ": "ai", "ଓ": "o", "ଔ": "au",
}
_ODIA_MATRAS = {
    "ା": "a", "ି": "i", "ୀ": "ee", "ୁ": "u", "ୂ": "oo",
    "ୃ": "ri", "େ": "e", "ୈ": "ai", "ୋ": "o", "ୌ": "au",
}
_ODIA_CONSONANTS = {
    "କ": "k", "ଖ": "kh", "ଗ": "g", "ଘ": "gh", "ଙ": "ng",
    "ଚ": "ch", "ଛ": "chh", "ଜ": "j", "ଝ": "jh", "ଞ": "ny",
    "ଟ": "t", "ଠ": "th", "ଡ": "d", "ଢ": "dh", "ଣ": "n",
    "ତ": "t", "ଥ": "th", "ଦ": "d", "ଧ": "dh", "ନ": "n",
    "ପ": "p", "ଫ": "ph", "ବ": "b", "ଭ": "bh", "ମ": "m",
    "ଯ": "y", "ୟ": "y", "ର": "r", "ଲ": "l", "ଳ": "l", "ଵ": "v", "ୱ": "w",
    "ଶ": "sh", "ଷ": "sh", "ସ": "s", "ହ": "h", "ଡ଼": "d", "ଢ଼": "dh",
}
_DEVA_VIRAMA = "्"
_ODIA_VIRAMA = "୍"
_SIGN_NASALS = {"ं": "n", "ँ": "n", "ଂ": "n", "ଁ": "n", "ः": "h", "ଃ": "h"}


def contains_indic_script(text: str) -> bool:
    """Returns True if text contains Hindi Devanagari or Odia script characters."""
    return bool(text and _INDIC_BLOCK_RE.search(text))


def normalize_unicode_text(text: str) -> str:
    """Applies NFKC normalization and converts Devanagari/Odia numerals to ASCII digits."""
    if not text:
        return ""
    norm = unicodedata.normalize("NFKC", text)
    norm = norm.translate(_DEVANAGARI_DIGITS).translate(_ODIA_DIGITS)
    norm = norm.replace("\u200c", "").replace("\u200d", "")
    return norm


def transliterate_indic_to_latin(word: str) -> str:
    """Deterministic Devanagari/Odia phonetic transliteration for fallback token matching."""
    out: List[str] = []
    n = len(word)
    i = 0
    while i < n:
        ch = word[i]
        # Combine nukta dot when present in consonant table
        if i + 1 < n and word[i + 1] in ("\u093c", "\u0b3c"):
            pair = word[i : i + 2]
            if pair in _DEVA_CONSONANTS or pair in _ODIA_CONSONANTS:
                ch = pair
                i += 1

        if ch in _DEVA_VOWELS:
            out.append(_DEVA_VOWELS[ch])
        elif ch in _ODIA_VOWELS:
            out.append(_ODIA_VOWELS[ch])
        elif ch in _DEVA_CONSONANTS or ch in _ODIA_CONSONANTS:
            cons = _DEVA_CONSONANTS.get(ch) or _ODIA_CONSONANTS[ch]
            out.append(cons)
            nxt = word[i + 1] if i + 1 < n else ""
            if nxt in (_DEVA_VIRAMA, _ODIA_VIRAMA):
                i += 1
            elif nxt in _DEVA_MATRAS:
                out.append(_DEVA_MATRAS[nxt])
                i += 1
            elif nxt in _ODIA_MATRAS:
                out.append(_ODIA_MATRAS[nxt])
                i += 1
            elif i + 1 < n:
                # Implicit schwa inside clusters; omit word-finally to align with English loanwords
                out.append("a")
        elif ch in _DEVA_MATRAS:
            out.append(_DEVA_MATRAS[ch])
        elif ch in _ODIA_MATRAS:
            out.append(_ODIA_MATRAS[ch])
        elif ch in _SIGN_NASALS:
            out.append(_SIGN_NASALS[ch])
        elif ch.isascii() and ch.isalnum():
            out.append(ch.lower())
        i += 1

    return "".join(out)


def _strip_indic_suffix(token: str) -> str:
    """Strips common trailing Hindi/Odia case suffixes if the stem matches a known term."""
    if token in _WORD_ALIASES or token in _INDIC_STOPWORDS:
        return token
    for suffix in ("ରେ", "ରୁ", "କୁ", "ଙ୍କ", "ର"):
        if token.endswith(suffix) and len(token) > len(suffix) + 1:
            stem = token[: -len(suffix)]
            if stem in _WORD_ALIASES:
                return stem
    return token


def normalize_query_for_retrieval(query: str) -> str:
    """
    Produces an ASCII/English-normalized search string for retrieval while leaving the
    guest's original query untouched for generation and display.
    Non-Indic ASCII queries are preserved with NFKC/Indic digit normalization only.
    """
    if not query or not query.strip():
        return query or ""

    normalized = normalize_unicode_text(query)
    if not contains_indic_script(normalized):
        return normalized

    working = normalized
    for src_phrase, dst_phrase in _PHRASE_REPLACEMENTS:
        if src_phrase in working:
            working = working.replace(src_phrase, f" {dst_phrase} ")

    tokens_out: List[str] = []
    for raw_span in _TOKEN_SPAN_RE.findall(working):
        if raw_span in ("।", "॥"):
            tokens_out.append(".")
            continue
        if raw_span in (".", ",", ";", "?", "!"):
            tokens_out.append(raw_span)
            continue
        if raw_span.isascii():
            tokens_out.append(raw_span)
            continue

        stem = _strip_indic_suffix(raw_span)
        if stem in _INDIC_STOPWORDS:
            continue
        if stem in _WORD_ALIASES:
            alias = _WORD_ALIASES[stem]
            if not tokens_out or tokens_out[-1] != alias:
                tokens_out.append(alias)
            continue

        latin = transliterate_indic_to_latin(stem)
        if latin:
            tokens_out.append(latin)

    collapsed = " ".join(tokens_out)
    collapsed = re.sub(r"\s+([.,;?!])", r"\1", collapsed)
    return collapsed.strip()
