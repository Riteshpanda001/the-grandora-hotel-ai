"""
Script to generate the authoritative 'The_Grandora_Hotel_Knowledge_Base.pdf'
based on Version 4.0 | Corrected edition | 23 November 2026.
"""

from pathlib import Path
from typing import Optional
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib.units import inch

DEFAULT_PDF_PATH = (
    Path(__file__).resolve().parent.parent
    / "knowledge_base"
    / "documents"
    / "The_Grandora_Hotel_Knowledge_Base.pdf"
)

styles = getSampleStyleSheet()

title_style = ParagraphStyle(
    'DocTitle',
    fontName='Helvetica-Bold',
    fontSize=22,
    leading=26,
    textColor=colors.HexColor('#1A365D'),
    spaceAfter=6
)
subtitle_style = ParagraphStyle(
    'DocSub',
    fontName='Helvetica',
    fontSize=13,
    leading=17,
    textColor=colors.HexColor('#2B6CB0'),
    spaceAfter=14
)
meta_style = ParagraphStyle(
    'DocMeta',
    fontName='Helvetica-Bold',
    fontSize=10,
    leading=14,
    textColor=colors.HexColor('#4A5568'),
    spaceAfter=12
)
h1_style = ParagraphStyle(
    'SectionH1',
    fontName='Helvetica-Bold',
    fontSize=13,
    leading=17,
    textColor=colors.HexColor('#1A365D'),
    spaceBefore=10,
    spaceAfter=5
)
h2_style = ParagraphStyle(
    'SectionH2',
    fontName='Helvetica-Bold',
    fontSize=10,
    leading=14,
    textColor=colors.HexColor('#2B6CB0'),
    spaceBefore=7,
    spaceAfter=3
)
body_style = ParagraphStyle(
    'Body',
    fontName='Helvetica',
    fontSize=8.5,
    leading=12.5,
    textColor=colors.HexColor('#2D3748'),
    spaceAfter=4
)
box_style = ParagraphStyle(
    'Callout',
    fontName='Helvetica',
    fontSize=8.5,
    leading=12,
    textColor=colors.HexColor('#744210'),
    spaceAfter=4
)

story = []

# --- PAGE 1: TITLE & COVER ---
story.append(Spacer(1, 25))
story.append(Paragraph("THE GRANDORA HOTEL", title_style))
story.append(Paragraph("Guest Knowledge Base", subtitle_style))
story.append(Paragraph("Authoritative reference for the hotel website and the AI guest assistant (RAG)", body_style))
story.append(Spacer(1, 10))
story.append(Paragraph("Version 4.0 | Corrected edition | 23 November 2026", meta_style))
story.append(Spacer(1, 15))

story.append(Paragraph("<b>Address:</b><br/>Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India", body_style))
story.append(Paragraph("<b>Front desk:</b> 9692229676 (24 hours)<br/><b>Email:</b> thegrandorahotel@gmail.com<br/><b>Website:</b> thegrandorahotel.com", body_style))
story.append(Spacer(1, 15))

status_notice = (
    "<b>Document status: DRAFT – not yet approved by hotel management.</b> Items marked <b>PENDING CONFIRMATION</b> "
    "are not confirmed and must not be guessed. The address wording is also pending verification (see Section 1.2).<br/><br/>"
    "This edition replaces Version 2.0 (28 pages) and the two Version 3.0 guest editions. It corrects the 17 issues found "
    "in the audit of the Version 2.0 file. See Section 13 for version history."
)
t_box = Table([[Paragraph(status_notice, box_style)]], colWidths=[7.2*inch])
t_box.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#FEFCBF')),
    ('BOX', (0,0), (-1,-1), 1, colors.HexColor('#D69E2E')),
    ('PADDING', (0,0), (-1,-1), 8),
]))
story.append(t_box)
story.append(PageBreak())

# --- PAGE 2: HOW TO USE & RULES FOR THE AI ASSISTANT ---
story.append(Paragraph("How to use this document & Rules for the AI assistant", h1_style))
story.append(Paragraph(
    "<b>Authoritative sections and FAQs:</b> Each subject has one authoritative section. "
    "The FAQs in Section 11 are retrieval-friendly summaries. If an FAQ and a main section ever differ, the main section governs.<br/><br/>"
    "<b>Status Labels:</b><br/>"
    "• <b>No label:</b> Stated in the hotel source document (Version 1.0) and preserved without change.<br/>"
    "• <b>PUBLISHED RATE:</b> A nightly room rate published by the hotel. Final-rate approval is pending.<br/>"
    "• <b>CALCULATED ESTIMATE:</b> Arithmetic on stated figures (e.g. nightly rate multiplied by nights). Not a hotel quotation.<br/>"
    "• <b>PENDING CONFIRMATION:</b> Missing, conflicting or unverified. Do not guess. Reply: 'Please contact the hotel front desk for confirmation.'<br/><br/>"
    "<b>Terminology:</b><br/>"
    "• <b>Brahmapur (Berhampur):</b> One city; the source uses both spellings.<br/>"
    "• <b>Nightly rate:</b> Rate per room, per night, in Indian Rupees (INR), excluding GST.<br/>"
    "• <b>Per-day (day-use) rate:</b> Separate type of booking but gives no figure or definition for. Entirely PENDING CONFIRMATION.<br/>"
    "• <b>Front desk:</b> Staffed 24 hours a day.<br/>"
    "• <b>Non-resident guest:</b> A guest who is not staying at the hotel.",
    body_style
))
story.append(Spacer(1, 8))

rules_text = (
    "<b>Rules for the AI assistant:</b><br/>"
    "1. Answer only with facts stated in this document. Never invent a price, policy, facility, timing, menu item, distance, address or contact detail.<br/>"
    "2. If a detail is <b>PENDING CONFIRMATION</b> or absent, reply exactly: <i>\"Please contact the hotel front desk for confirmation.\"</i><br/>"
    "3. State the unit of every price (per room, per night, per guest, per event) and that room rates exclude GST.<br/>"
    "4. Quote nightly rates as published rates and add that the final rate and availability must be confirmed with the front desk. Never call them final or guaranteed.<br/>"
    "5. Treat calculated totals as estimates, never as quotations. Do not calculate a final quote.<br/>"
    "6. Do not combine discounts and do not quote a GST percentage.<br/>"
    "7. Do not state a day-use duration or day-use rate; both are pending.<br/>"
    "8. Do not state any figure that is not in this document, including figures from other versions or documents.<br/>"
    "9. Do not promise an extra bed, a visitor in a room, availability, or a booking confirmation.<br/>"
    "10. Give the address exactly as written in Section 1.1 and mention that its official form is pending."
)
t_rules = Table([[Paragraph(rules_text, body_style)]], colWidths=[7.2*inch])
t_rules.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#EDF2F7')),
    ('BOX', (0,0), (-1,-1), 1, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 8),
]))
story.append(t_rules)
story.append(PageBreak())

# --- SECTION 1: HOTEL OVERVIEW & CONTACT ---
story.append(Paragraph("1. Hotel overview and contact", h1_style))
story.append(Paragraph("<b>1.1 Hotel profile:</b> The Grandora Hotel is a full-service hotel for business, leisure and family stays. Hotel staff and the front desk are available 24 hours a day, 7 days a week.", body_style))

h_profile = [
    ["Item", "Details"],
    ["Hotel name", "The Grandora Hotel"],
    ["Address (hotel profile)", "Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India\nOfficial postal formatting: PENDING CONFIRMATION (P47)"],
    ["Landmark", "Near the National Institute of Science and Technology (NIST), Brahmapur (Berhampur)"],
    ["Front desk phone", "9692229676 (24 hours)"],
    ["Email", "thegrandorahotel@gmail.com"],
    ["Website", "thegrandorahotel.com"],
    ["General Manager", "Ritesh Kumar Panda"],
    ["Operating hours", "Open 24 hours a day, 7 days a week"],
    ["Check-in & check-out", "See Section 6.1 (Check-in 2:00 PM, Check-out 11:00 AM)"],
    ["Identification required", "See Section 7.1"]
]
t_hp = Table(h_profile, colWidths=[2.2*inch, 5.0*inch])
t_hp.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 8),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3.5),
]))
story.append(t_hp)
story.append(Spacer(1, 6))

story.append(Paragraph("<b>1.2 Address status and city name:</b> Address status: The address above is the full form from the hotel profile. Official postal formatting is PENDING CONFIRMATION (P47). Use the profile form exactly as written. City name: Brahmapur and Berhampur are two spellings of the same city.", body_style))
story.append(Paragraph("<b>1.3 Hotel details not provided:</b> Google Maps link, GPS coordinates, WhatsApp number, social media pages, star rating, year of establishment, room and floor counts, hotel registration and GST registration details: PENDING CONFIRMATION (P08, P40, P46).", body_style))
story.append(Spacer(1, 10))

# --- SECTION 2: ROOMS AND AMENITIES ---
story.append(Paragraph("2. Rooms and amenities", h1_style))
story.append(Paragraph("<b>2.1 Room categories:</b> The hotel has five room categories:", body_style))

room_cats = [
    ["Room category", "Description", "Size", "Max adults", "Max children", "Max guests", "Bed configuration"],
    ["Deluxe Room", "Comfortable accommodation with elegant interiors.", "28 sq. m.", "2", "1", "3", "1 King bed or 2 Twin beds"],
    ["Premium Room", "Spacious room with upgraded comfort and amenities.", "34 sq. m.", "2", "1", "3", "1 King bed"],
    ["Executive Suite", "Premium suite designed for business and leisure stays.", "50 sq. m.", "2", "1", "3", "1 King bed + living area"],
    ["Luxury Suite", "Spacious luxury accommodation with an exclusive experience.", "70 sq. m.", "2", "2", "4", "1 King bed + living and dining area"],
    ["Family Room", "Comfortable accommodation suitable for families.", "45 sq. m.", "2", "2", "4", "1 King bed + 1 Twin bed, or 2 Queen beds"]
]
t_rc = Table(room_cats, colWidths=[1.1*inch, 1.8*inch, 0.7*inch, 0.6*inch, 0.6*inch, 0.6*inch, 1.8*inch])
t_rc.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 7.5),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3),
]))
story.append(t_rc)
story.append(PageBreak())

# --- SECTION 2.2 & 3: IN-ROOM AMENITIES & RATES ---
story.append(Paragraph("2.2 In-room amenities", h2_style))
amenities_table = [
    ["Amenity", "Deluxe Room", "Premium Room", "Executive Suite", "Luxury Suite", "Family Room"],
    ["Air conditioning", "Yes", "Yes", "Yes", "Yes", "Yes"],
    ["LED television", "Yes", "Yes", "Yes", "Yes", "Yes"],
    ["Tea and coffee maker", "Yes", "Yes", "Yes", "Yes", "Yes"],
    ["In-room safe", "Yes", "Yes", "Yes", "Yes", "Yes"],
    ["Private bathroom with hot water", "Yes", "Yes", "Yes", "Yes", "Yes"],
    ["Free Wi-Fi", "No", "No", "Yes", "Yes", "Yes"],
    ["Mini fridge", "No", "No", "Yes", "Yes", "Yes"],
    ["Buffet breakfast (included in room rate)", "Yes", "Yes", "Yes", "Yes", "Yes"]
]
t_am = Table(amenities_table, colWidths=[2.2*inch, 1.0*inch, 1.0*inch, 1.0*inch, 1.0*inch, 1.0*inch])
t_am.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 8),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3),
]))
story.append(t_am)
story.append(Paragraph("<i>Wi-Fi options for Deluxe & Premium guests, speed, and mini-fridge contents: PENDING CONFIRMATION (P11, P12).</i>", body_style))
story.append(Spacer(1, 6))

story.append(Paragraph("3. Room rates and pricing", h1_style))
story.append(Paragraph("<b>3.1 Status of the rates:</b> Published indicative nightly rates, excluding GST. Final-rate approval is pending (P04). Quote as published rates, state unit (per room, per night, in INR, excluding GST), and confirm with front desk before booking.", body_style))

rate_table = [
    ["Room category", "Published rate per room per night (INR)", "GST Status", "Status"],
    ["Deluxe Room", "₹3,000", "Excluded; GST rate PENDING CONFIRMATION", "PUBLISHED RATE"],
    ["Premium Room", "₹4,000", "Excluded; GST rate PENDING CONFIRMATION", "PUBLISHED RATE"],
    ["Executive Suite", "₹6,000", "Excluded; GST rate PENDING CONFIRMATION", "PUBLISHED RATE"],
    ["Luxury Suite", "₹8,000", "Excluded; GST rate PENDING CONFIRMATION", "PUBLISHED RATE"],
    ["Family Room", "₹5,000", "Excluded; GST rate PENDING CONFIRMATION", "PUBLISHED RATE"]
]
t_r = Table(rate_table, colWidths=[1.8*inch, 2.2*inch, 2.0*inch, 1.2*inch])
t_r.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 8),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3.5),
]))
story.append(t_r)
story.append(Spacer(1, 4))
story.append(Paragraph("<b>3.3 Per-day (day-use) rates:</b> The source gives no per-day rate for any room category. Timings and rates: PENDING CONFIRMATION (P01, P02). Reply with: <i>\"Please contact the hotel front desk for confirmation.\"</i><br/><b>3.4 GST & taxes:</b> Excluded from room rates. Current GST rate is not stated (PENDING CONFIRMATION P06).", body_style))
story.append(PageBreak())

# --- SECTION 4 & 5: OFFERS & BOOKING ---
story.append(Paragraph("4. Discounts, offers and seasonal rates", h1_style))
offers_table = [
    ["Offer", "Condition", "Stated benefit"],
    ["Long stay", "Stay 3 or more nights", "10% off the room rate"],
    ["Advance booking", "Book 30 or more days in advance", "5% off the room rate"],
    ["Group booking", "Book 5 or more rooms (call the front desk)", "12% off the room rate"],
    ["Peak season", "Festival and holiday periods, including December and January", "Rates may be higher. Confirm final rate before booking."]
]
t_off = Table(offers_table, colWidths=[1.8*inch, 2.8*inch, 2.6*inch])
t_off.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 8),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3.5),
]))
story.append(t_off)
story.append(Paragraph("<i>Combining offers and GST: PENDING CONFIRMATION (P07). Do not combine discounts and do not quote a GST percentage. Peak season dates/rates: PENDING CONFIRMATION (P05).</i>", body_style))
story.append(Spacer(1, 6))

story.append(Paragraph("5. Booking and reservations", h1_style))
story.append(Paragraph(
    "• <b>Channels:</b> Phone 9692229676 (24 hours), Email thegrandorahotel@gmail.com, Website thegrandorahotel.com, In person at front desk.<br/>"
    "• <b>Online booking/payment:</b> PENDING CONFIRMATION (P14).<br/>"
    "• <b>Booking deposit:</b> One night's rate of booked room, taken at booking and adjusted in final bill.<br/>"
    "• <b>Payment methods:</b> Cash, credit/debit card, UPI or bank transfer.<br/>"
    "• <b>Security deposit:</b> None. Only the booking deposit applies.<br/>"
    "• <b>Cancellation:</b> Free cancellation up to 48 hours before check-in. Cancelled within 48 hours: one night's rate is charged. No-show: full first night's rate charged.<br/>"
    "• <b>Refunds:</b> Eligible refunds returned to original payment method within 7 working days.<br/>"
    "• <b>Group bookings:</b> 5 or more rooms receive 12% discount. Call front desk on 9692229676.<br/>"
    "• <b>Walk-in reservations:</b> Supported at front desk; same-day availability/rates: PENDING CONFIRMATION (P19).",
    body_style
))
story.append(PageBreak())

# --- SECTION 6 & 7: CHECK-IN/OUT & GUEST RULES ---
story.append(Paragraph("6. Check-in, check-out and stay policies", h1_style))
story.append(Paragraph("• <b>Standard check-in:</b> 2:00 PM<br/>• <b>Standard check-out:</b> 11:00 AM<br/>The hotel and front desk operate 24 hours a day.", body_style))

el_table = [
    ["Service", "When", "Charge"],
    ["Early check-in", "10:00 AM to 2:00 PM", "25% of one night's rate"],
    ["Early check-in", "Before 10:00 AM", "50% of one night's rate"],
    ["Late check-out", "After 11:00 AM until 2:00 PM", "25% of one night's rate"],
    ["Late check-out", "After 2:00 PM until 6:00 PM", "50% of one night's rate"],
    ["Late check-out", "After 6:00 PM", "A full night is charged"]
]
t_el = Table(el_table, colWidths=[2.2*inch, 2.5*inch, 2.5*inch])
t_el.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 8),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3.5),
]))
story.append(t_el)
story.append(Paragraph(
    "• <b>Children rules:</b> Children under 5 years stay free using existing bedding.<br/>"
    "• <b>Extra bed:</b> ₹800 per night, subject to availability and maximum room guests. Unresolved conflict: bed type and whether it increases occupancy limit are PENDING CONFIRMATION (P09). Do not promise an extra bed.",
    body_style
))
story.append(Spacer(1, 6))

story.append(Paragraph("7. Guest rules", h1_style))
story.append(Paragraph(
    "• <b>7.1 Identification:</b> Valid government photo ID is required. Foreign guests must show passport and visa.<br/>"
    "• <b>7.2 Smoking:</b> Allowed only in designated areas. Cleaning fee applies for smoking in rooms (fee amount: PENDING CONFIRMATION P34).<br/>"
    "• <b>7.3 Visitors:</b> Stated rules: Visitors allowed in lobby and restaurant only, and must register; visitors not allowed in rooms after 10:00 PM. Unresolved contradiction: Whether visitors may enter rooms at any time is PENDING CONFIRMATION (P35). Refer room visit inquiries to front desk.<br/>"
    "• <b>7.4 Pets:</b> Pets are not allowed, except service animals.<br/>"
    "• <b>7.5 Damage:</b> Guests responsible for damage to property. Illegal substances and weapons are prohibited.",
    body_style
))
story.append(PageBreak())

# --- SECTION 8, 9, 10: FACILITIES, DINING, LOCATION ---
story.append(Paragraph("8. Facilities and services", h1_style))
story.append(Paragraph(
    "• <b>Swimming pool:</b> Available to guests, 7:00 AM to 8:00 PM.<br/>"
    "• <b>Fitness center:</b> Available to guests, 6:00 AM to 10:00 PM.<br/>"
    "• <b>Wi-Fi:</b> Free in Executive Suite, Luxury Suite, Family Room, and banquet halls.<br/>"
    "• <b>Parking:</b> Free guest parking.<br/>"
    "• <b>Business center:</b> Available.<br/>"
    "• <b>Housekeeping:</b> Daily housekeeping.<br/>"
    "• <b>Lifts and power backup:</b> Lifts serve all floors. Power backup available.<br/>"
    "• <b>Laundry:</b> Shirt/T-shirt ₹60, Trousers ₹70, Saree ₹120, Suit dry clean ₹300. Same-day return if handed before 10:00 AM. Express +50%.<br/>"
    "• <b>Banquet & Conference:</b> Grand Banquet Hall (capacity up to 200 guests, ₹25,000/day); Conference Hall (capacity up to 50 guests, ₹8,000/half day 4 hours, ₹14,000/full day). Book 7 days in advance on 9692229676.<br/>"
    "• <b>Airport pick-up/drop-off:</b> On request; inform front desk in advance. Charges: PENDING CONFIRMATION (P25).",
    body_style
))
story.append(Spacer(1, 6))

story.append(Paragraph("9. Dining and room service", h1_style))
dining_sched = [
    ["Service", "Timings", "Details"],
    ["Breakfast", "7:00 AM to 10:30 AM", "Buffet; included in room rate for all five room categories"],
    ["Lunch", "12:30 PM to 3:30 PM", "Multi-cuisine, vegetarian and non-vegetarian"],
    ["Dinner", "7:30 PM to 11:00 PM", "Multi-cuisine, vegetarian and non-vegetarian"],
    ["Room service", "24 hours", "Limited menu after 11:00 PM; 10% service charge on orders"]
]
t_ds = Table(dining_sched, colWidths=[1.8*inch, 2.2*inch, 3.2*inch])
t_ds.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 8),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3.5),
]))
story.append(t_ds)
story.append(Paragraph("<b>Prices:</b> Breakfast buffet (non-resident guests) ₹350 | Vegetarian thali ₹300 | Non-vegetarian thali ₹400 | Dinner buffet ₹550 | Tea or coffee ₹80 | Bottled water (1 litre) ₹30.<br/><i>Menu items, dietary coverage for children, and GST on dining: PENDING CONFIRMATION (P13, P29, P30).</i>", body_style))
story.append(Spacer(1, 6))

story.append(Paragraph("10. Location, transport, safety and emergency", h1_style))
story.append(Paragraph(
    "• <b>Railway station:</b> Berhampur (Brahmapur) Railway Station (~15 km). Taxi costs about ₹400 to ₹600.<br/>"
    "• <b>Bus stand:</b> Berhampur (Brahmapur) bus stand (~15 km).<br/>"
    "• <b>Airport:</b> Biju Patnaik International Airport, Bhubaneswar (~170 km, 3.5 to 4 hours by road). Hotel pick-up/drop on request.<br/>"
    "• <b>Safety & Security:</b> 24-hour CCTV & security, fire alarms, sprinklers, emergency exits on every floor, first aid at front desk.<br/>"
    "• <b>Emergency numbers:</b> Police 100, Fire 101, Ambulance 102, National emergency 112, Hotel front desk 9692229676.<br/>"
    "• <b>Nearest hospital:</b> MKCG (~15 km away).<br/>"
    "• <b>Complaint procedure:</b> Dial 0 from room phone. Maintenance requests handled in ~30 mins. Unresolved complaints go to Duty Manager or email thegrandorahotel@gmail.com.<br/>"
    "• <b>Nearby attractions & local transport:</b> PENDING CONFIRMATION (P41, P49).",
    body_style
))
story.append(PageBreak())

# --- SECTION 11: KEY FAQS ---
story.append(Paragraph("11. Frequently asked questions (Authoritative Summaries)", h1_style))
faqs = [
    ("Q1. What is the address of The Grandora Hotel?", "A: Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India. Official postal formatting: PENDING CONFIRMATION (Section 1.2)."),
    ("Q2. What is the front desk phone number?", "A: 9692229676, staffed 24 hours (Section 1.1)."),
    ("Q3. What are the hotel email address and website?", "A: Email thegrandorahotel@gmail.com; website thegrandorahotel.com (Section 1.1)."),
    ("Q4. Who is the General Manager?", "A: Ritesh Kumar Panda (Section 1.1)."),
    ("Q8. What room categories are available?", "A: Five: Deluxe Room, Premium Room, Executive Suite, Luxury Suite and Family Room (Section 2.1)."),
    ("Q14. Is Wi-Fi free in my room?", "A: Only in the Executive Suite, Luxury Suite and Family Room (Section 2.2). Options for the Deluxe Room and Premium Room are PENDING CONFIRMATION."),
    ("Q15. Which rooms have a mini fridge?", "A: Only the Executive Suite, Luxury Suite and Family Room (Section 2.2)."),
    ("Q17. What are the nightly room rates?", "A: Published nightly rates: Deluxe Room ₹3,000, Premium Room ₹4,000, Executive Suite ₹6,000, Luxury Suite ₹8,000, Family Room ₹5,000 per room per night, excluding GST. Confirm final rate and availability with front desk."),
    ("Q18. Are the listed room prices final?", "A: Not yet confirmed as final. They are published rates described as indicative until final pricing is confirmed (Section 3.1)."),
    ("Q19. Do the rates include GST?", "A: No. GST is added as per government rules. The GST rate is PENDING CONFIRMATION (Section 3.4)."),
    ("Q20. What is the per-day (day-use) rate?", "A: PENDING CONFIRMATION. It is not assumed to equal the nightly rate (Section 3.3). Please contact the hotel front desk for confirmation."),
    ("Q23. What discounts are available?", "A: Long stay (3+ nights: 10%), advance booking (30+ days: 5%), group booking (5+ rooms: 12%). Whether they can be combined is PENDING CONFIRMATION (Section 4.1)."),
    ("Q32. What is the cancellation policy?", "A: Free cancellation up to 48 hours before check-in; within 48 hours one night's rate is charged (Section 5.4)."),
    ("Q39/Q40. What are check-in and check-out times?", "A: Check-in is 2:00 PM; check-out is 11:00 AM (Section 6.1)."),
    ("Q44. Do children stay free?", "A: Children under 5 years stay free using existing bedding (Section 6.3)."),
    ("Q46. How much is an extra bed?", "A: ₹800 per night, subject to availability and room maximum guests. Eligibility is PENDING CONFIRMATION (Section 6.4)."),
    ("Q48. Is breakfast included in the room rate?", "A: Yes, a buffet breakfast is included for all five room categories (Section 9.1)."),
    ("Q61. What banquet and conference halls are available?", "A: Grand Banquet Hall (up to 200 guests, ₹25,000/day) and Conference Hall (up to 50 guests, ₹8,000/half day, ₹14,000/full day) (Section 8.3)."),
    ("Q66. Are pets allowed?", "A: No, except service animals (Section 7.4).")
]
for q, a in faqs:
    story.append(Paragraph(f"<b>{q}</b>", h2_style))
    story.append(Paragraph(a, body_style))

story.append(PageBreak())

# --- SECTION 12 & 13: PENDING CONFIRMATION REGISTER & VERSION HISTORY ---
story.append(Paragraph("12. Pending confirmation register (Summary of 50 items)", h1_style))
story.append(Paragraph("Until management confirms an item, the assistant replies: <i>\"Please contact the hotel front desk for confirmation.\"</i> Item IDs are for management use and should not be quoted to guests.", body_style))
story.append(Paragraph(
    "• <b>High Priority Items:</b> P01 (Per-day room rates), P02 (Day-use booking definition & timings), P03 (Unexplained source rate column), P04 (Final rate approval), P05 (Peak-season dates & rates), P06 (Current GST rates & coverage), P07 (Combining discounts), P14 (Online booking & online payment availability), P16 (Reservation modification rules & fees), P17 (Cancellation channel & written notice requirements), P25 (Airport transfer charges & notice period), P35 (Visitor room access clarification), P40 (Google Maps link and GPS coordinates), P42 (MKCG hospital full details, nearest pharmacy, in-house doctor), P47 (Official postal address formatting).<br/><br/>"
    "• <b>Medium Priority Items:</b> P09 (Extra bed eligibility), P10 (Definition of child above 5), P11 (Wi-Fi in Deluxe & Premium rooms), P13 (Breakfast coverage for children), P15 (Booking confirmation method), P18 (Eligible refund timeline), P19 (Walk-in availability/rates), P20 (Group & banquet deposit terms), P21 (Pool access rules), P23 (Business center hours/charges), P24 (Parking capacity/valet), P27 (Wheelchair accessibility), P29 (Detailed menus), P30 (Thali meal period), P31 (Room service menu/minimum order), P32 (Laundry pricing unit), P33 (Banquet inclusions & hours), P34 (Smoking cleaning fee), P37 (Damage assessment schedule), P38 (Accepted ID types), P44 (Duty Manager contact), P49 (Nearby attractions).",
    body_style
))
story.append(Spacer(1, 10))

story.append(Paragraph("13. Document control & Version history", h1_style))
doc_history = [
    ["Version", "Document", "Date", "Notes"],
    ["1.0", "The Grandora Hotel Information (9 pages)", "22 Nov 2026", "Original hotel source document."],
    ["2.0", "Complete Hotel Information (28 pages)", "22 Nov 2026", "Rebuilt from Version 1.0."],
    ["3.0", "Two guest-facing editions (9 & 12 pages)", "22 Nov 2026", "Consolidated from Version 2.0."],
    ["4.0", "This corrected edition", "23 Nov 2026", "Rebuilt from Version 2.0 after audit. Rates, timings, and contact details cross-checked."]
]
t_hist = Table(doc_history, colWidths=[0.8*inch, 2.5*inch, 1.2*inch, 2.7*inch])
t_hist.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#2B6CB0')),
    ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('FONTSIZE', (0,0), (-1,-1), 8),
    ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#CBD5E0')),
    ('PADDING', (0,0), (-1,-1), 3.5),
]))
story.append(t_hist)
story.append(Spacer(1, 10))
story.append(Paragraph("<b>13.2 Status and approval:</b> DRAFT – not yet approved by hotel management. General Manager: Ritesh Kumar Panda. Owner: The Grandora Hotel management.", body_style))


def generate_pdf(output_path: Optional[Path] = None) -> Path:
    """Builds and writes the official knowledge-base PDF on explicit invocation only."""
    target_path = Path(output_path) if output_path else DEFAULT_PDF_PATH
    target_path.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(target_path),
        pagesize=letter,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40,
    )
    doc.build(list(story))
    print(f"Generated official PDF successfully at: {target_path}")
    return target_path


if __name__ == "__main__":
    generate_pdf()
