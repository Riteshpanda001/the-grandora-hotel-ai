"""
Authoritative Hotel Information Endpoint.
Returns the complete official property metadata, 5 room categories, dining, facilities, and policies.
"""

from fastapi import APIRouter
from typing import Dict, Any

router = APIRouter(tags=["Hotel Information"])

OFFICIAL_HOTEL_INFO: Dict[str, Any] = {
    "hotelName": "The Grandora Hotel",
    "location": {
        "address": "Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India",
        "city": "Brahmapur (Berhampur)",
        "state": "Odisha",
        "country": "India",
        "postalCode": "761008",
        "phone": "9692229676",
        "email": "thegrandorahotel@gmail.com",
    },
    "overview": {
        "name": "The Grandora Hotel",
        "tagline": "Luxury • Comfort • Hospitality",
        "address": "Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India",
        "district": "Brahmapur (Berhampur), Odisha",
        "landmark": "Near the National Institute of Science and Technology (NIST), Brahmapur (Berhampur)",
        "phone": "9692229676",
        "email": "thegrandorahotel@gmail.com",
        "website": "thegrandorahotel.com",
        "generalManager": "Ritesh Kumar Panda",
        "frontDeskHours": "Open 24 hours daily, 7 days a week",
        "documentStatus": "DRAFT – not yet approved by hotel management. Items marked PENDING CONFIRMATION are not confirmed and must not be guessed.",
        "summary": "The Grandora Hotel is a full-service hotel for business, leisure and family stays located at Institute Park, Pallur Hills, Golanthara near NIST in Brahmapur (Berhampur), Odisha. Hotel staff and the front desk operate 24 hours a day, 7 days a week.",
        "hospitalityNote": "Our 24-hour Front Desk and hotel staff coordinate guest arrivals, dining arrangements, conference facilities, and local inquiries. Official postal address formatting and final rates remain subject to written management confirmation.",
        "highlights": [
            "24-hour Front Desk and guest assistance (Phone: 9692229676)",
            "Five distinct room categories: Deluxe, Premium, Executive Suite, Luxury Suite, and Family Room",
            "Buffet breakfast included in room rate across all five room categories",
            "Grand Banquet Hall (up to 200 guests) and Conference Hall (up to 50 guests)",
            "Swimming pool (07:00–20:00) and Fitness Center (06:00–22:00)",
            "Complimentary on-site guest parking and 24-hour power backup"
        ],
        "taxNotice": "All published room rates are in INR, per room per night, excluding GST. Final rate and room availability must be confirmed with the front desk before booking. Multi-night estimates are Calculated Estimates, not binding quotations."
    },
    "rooms": [
        {
            "id": "deluxe-room",
            "name": "Deluxe Room",
            "subtitle": "Comfortable accommodation with elegant interiors",
            "area": "28 sq. m.",
            "bedConfiguration": "1 King bed or 2 Twin beds",
            "maxOccupancy": "Up to 3 Guests (Max 2 Adults, 1 Child)",
            "maxAdults": 2,
            "maxChildren": 1,
            "maxGuests": 3,
            "rateStatus": "published",
            "rateStatusLabel": "Published Rate",
            "publishedRateInr": 3000,
            "rateNote": "Published rate per room per night (INR). Excludes GST. Final rate and availability confirm with front desk.",
            "shortDescription": "A comfortable 28 sq. m. guestroom with elegant interiors, private bathroom with hot water, LED TV, tea/coffee maker, and in-room safe.",
            "fullDescription": "The Deluxe Room offers 28 sq. m. of comfortable accommodation featuring 1 King bed or 2 Twin beds, air conditioning, LED television, tea/coffee maker, in-room safe, and private bathroom with hot water. Buffet breakfast is included. (Wi-Fi arrangements for Deluxe Room guests: Pending Confirmation).",
            "facilities": [
                "Air conditioning",
                "LED television",
                "Tea and coffee maker",
                "In-room safe",
                "Private bathroom with hot water",
                "Buffet breakfast included in room rate",
                "Daily housekeeping"
            ],
            "imageUrl": "/src/assets/images/room_deluxe_king_1795429826585.jpg",
            "imageAlt": "The Grandora Hotel Deluxe Room with elegant king bed setup"
        },
        {
            "id": "premium-room",
            "name": "Premium Room",
            "subtitle": "Spacious room with upgraded comfort and amenities",
            "area": "34 sq. m.",
            "bedConfiguration": "1 King bed",
            "maxOccupancy": "Up to 3 Guests (Max 2 Adults, 1 Child)",
            "maxAdults": 2,
            "maxChildren": 1,
            "maxGuests": 3,
            "rateStatus": "published",
            "rateStatusLabel": "Published Rate",
            "publishedRateInr": 4000,
            "rateNote": "Published rate per room per night (INR). Excludes GST. Final rate and availability confirm with front desk.",
            "shortDescription": "An expanded 34 sq. m. room designed with upgraded comfort, 1 King bed, private bathroom with hot water, and inclusive breakfast.",
            "fullDescription": "Spacious 34 sq. m. accommodation tailored for guests seeking additional room and upgraded finishes. Outfitted with 1 King bed, air conditioning, LED television, in-room safe, and full hot-water bathroom. Buffet breakfast included. (Wi-Fi options for Premium Room: Pending Confirmation).",
            "facilities": [
                "Air conditioning",
                "LED television",
                "Tea and coffee maker",
                "In-room safe",
                "Private bathroom with hot water",
                "Buffet breakfast included in room rate",
                "Daily housekeeping"
            ],
            "imageUrl": "/src/assets/images/room_deluxe_king_1795429826585.jpg",
            "imageAlt": "The Grandora Hotel Premium Room with upgraded space and king bed"
        },
        {
            "id": "executive-suite",
            "name": "Executive Suite",
            "subtitle": "Premium suite designed for business and leisure stays",
            "area": "50 sq. m.",
            "bedConfiguration": "1 King bed + Dedicated living area",
            "maxOccupancy": "Up to 3 Guests (Max 2 Adults, 1 Child)",
            "maxAdults": 2,
            "maxChildren": 1,
            "maxGuests": 3,
            "rateStatus": "published",
            "rateStatusLabel": "Published Rate",
            "publishedRateInr": 6000,
            "rateNote": "Published rate per room per night (INR). Excludes GST. Final rate and availability confirm with front desk.",
            "shortDescription": "A 50 sq. m. suite featuring a dedicated living area, free Wi-Fi, mini fridge, 1 King bed, and complimentary buffet breakfast.",
            "fullDescription": "Ideal for corporate executives and leisure travelers desiring partitioned lounging space, the Executive Suite pairs 50 sq. m. of refined interiors with a separate living area, 1 King bed, complimentary high-speed Wi-Fi, in-room mini fridge, safe, and en-suite bath.",
            "facilities": [
                "Dedicated living area",
                "Free Wi-Fi included",
                "In-room mini fridge",
                "Air conditioning",
                "LED television",
                "Tea and coffee maker",
                "In-room safe & hot water bath",
                "Buffet breakfast included in room rate"
            ],
            "imageUrl": "/src/assets/images/room_executive_suite_1795429827958.jpg",
            "imageAlt": "The Grandora Hotel Executive Suite living area with sofa seating"
        },
        {
            "id": "luxury-suite",
            "name": "Luxury Suite",
            "subtitle": "Spacious luxury accommodation with living and dining area",
            "area": "70 sq. m.",
            "bedConfiguration": "1 King bed + Living and dining area",
            "maxOccupancy": "Up to 4 Guests (Max 2 Adults, 2 Children)",
            "maxAdults": 2,
            "maxChildren": 2,
            "maxGuests": 4,
            "rateStatus": "published",
            "rateStatusLabel": "Published Rate",
            "publishedRateInr": 8000,
            "rateNote": "Published rate per room per night (INR). Excludes GST. Final rate and availability confirm with front desk.",
            "shortDescription": "Expansive 70 sq. m. suite with integrated living and dining areas, free Wi-Fi, mini fridge, and accommodation for up to 4 guests.",
            "fullDescription": "The premier suite in our collection, spanning 70 sq. m. with a private master king bedroom, integrated living and dining space, complimentary Wi-Fi, mini fridge, and comprehensive amenities. Buffet breakfast is included.",
            "facilities": [
                "Integrated living & dining area",
                "Free Wi-Fi included",
                "In-room mini fridge",
                "Air conditioning",
                "LED television",
                "Tea and coffee maker",
                "In-room safe & private bath",
                "Buffet breakfast included in room rate"
            ],
            "imageUrl": "/src/assets/images/room_presidential_suite_1795429847526.jpg",
            "imageAlt": "The Grandora Hotel Luxury Suite featuring living and dining space"
        },
        {
            "id": "family-room",
            "name": "Family Room",
            "subtitle": "Comfortable accommodation suitable for families",
            "area": "45 sq. m.",
            "bedConfiguration": "1 King bed + 1 Twin bed, or 2 Queen beds",
            "maxOccupancy": "Up to 4 Guests (Max 2 Adults, 2 Children)",
            "maxAdults": 2,
            "maxChildren": 2,
            "maxGuests": 4,
            "rateStatus": "published",
            "rateStatusLabel": "Published Rate",
            "publishedRateInr": 5000,
            "rateNote": "Published rate per room per night (INR). Excludes GST. Final rate and availability confirm with front desk.",
            "shortDescription": "A 45 sq. m. family-friendly room accommodating up to 4 guests, equipped with free Wi-Fi, mini fridge, and inclusive breakfast.",
            "fullDescription": "Tailored specifically for families traveling together, providing 45 sq. m. of living space with flexible bedding (1 King + 1 Twin, or 2 Queen beds), free Wi-Fi, in-room mini fridge, and breakfast buffet for the family.",
            "facilities": [
                "Flexible family bed configuration",
                "Free Wi-Fi included",
                "In-room mini fridge",
                "Air conditioning",
                "LED television",
                "Tea and coffee maker",
                "In-room safe & private bath",
                "Buffet breakfast included in room rate"
            ],
            "imageUrl": "/src/assets/images/room_deluxe_king_1795429826585.jpg",
            "imageAlt": "The Grandora Hotel Family Room configured for multi-guest comfort"
        }
    ],
    "facilities": [
        {
            "id": "swimming-pool",
            "name": "Swimming Pool",
            "category": "Recreation",
            "hours": "07:00 – 20:00 daily",
            "accessNote": "Available to registered hotel guests (charges/access rules: Pending Confirmation)",
            "description": "On-site swimming pool open daily from 7:00 AM to 8:00 PM for guest relaxation and fitness.",
            "iconName": "waves",
            "imageUrl": "/src/assets/images/facility_wellness_pool_1795429826371.jpg"
        },
        {
            "id": "fitness-center",
            "name": "Fitness Center",
            "category": "Wellness & Fitness",
            "hours": "06:00 – 22:00 daily",
            "accessNote": "Available to registered hotel guests (equipment & age limits: Pending Confirmation)",
            "description": "Well-maintained fitness studio open daily from 6:00 AM to 10:00 PM for daily workouts.",
            "iconName": "dumbbell"
        },
        {
            "id": "front-desk-concierge",
            "name": "24-Hour Front Desk & Support",
            "category": "Guest Services",
            "hours": "Open 24 hours daily (Phone: 9692229676)",
            "accessNote": "Staffed 24/7 for all guest inquiries, check-in, and maintenance assistance",
            "description": "24-hour front desk providing check-in assistance, guest coordination, and emergency response.",
            "iconName": "concierge"
        },
        {
            "id": "banquet-conference",
            "name": "Grand Banquet & Conference Halls",
            "category": "Events & Meetings",
            "hours": "Advance booking required (7 days notice)",
            "accessNote": "Grand Banquet: ₹25,000/day · Conference Hall: ₹8,000/half-day, ₹14,000/full day",
            "description": "Grand Banquet Hall accommodating up to 200 guests and Conference Hall accommodating up to 50 guests. Projector, sound system, and Wi-Fi included. Call front desk on 9692229676.",
            "iconName": "briefcase"
        },
        {
            "id": "guest-parking",
            "name": "Free Guest Parking",
            "category": "Parking & Transport",
            "hours": "24 hours daily",
            "accessNote": "Free parking for registered hotel guests (capacity & vehicle types: Pending Confirmation)",
            "description": "Convenient on-site parking available without additional parking fee for registered guests.",
            "iconName": "car"
        },
        {
            "id": "power-backup-lifts",
            "name": "Power Backup & Lifts to All Floors",
            "category": "Infrastructure & Connectivity",
            "hours": "Continuous 24/7 availability",
            "accessNote": "Lifts serve all floors; 24-hour electrical power backup installed",
            "description": "Full elevator access to all guest floors and automatic generator backup ensuring uninterrupted comfort.",
            "iconName": "wifi"
        }
    ],
    "dining": [
        {
            "id": "hotel-restaurant",
            "name": "Hotel Restaurant & Dining",
            "type": "Multi-Cuisine Restaurant",
            "cuisine": "Multi-Cuisine Vegetarian & Non-Vegetarian",
            "description": "Serving breakfast buffet, vegetarian thalis, non-vegetarian thalis, and evening dinner buffet with multi-cuisine selections.",
            "dietaryNote": "Vegetarian and non-vegetarian selections available daily.",
            "timings": [
                {"service": "Breakfast Buffet", "hours": "07:00 – 10:30", "days": "Daily", "confirmed": True},
                {"service": "Lunch Service", "hours": "12:30 – 15:30", "days": "Daily", "confirmed": True},
                {"service": "Dinner Service", "hours": "19:30 – 23:00", "days": "Daily", "confirmed": True}
            ],
            "highlights": [
                "Buffet breakfast included in the room rate for all five room categories (₹350 for non-residents)",
                "Vegetarian thali (₹300) and Non-vegetarian thali (₹400)",
                "Dinner buffet available daily (₹550)",
                "Fresh tea or coffee (₹80) and packaged bottled water 1L (₹30)"
            ],
            "reservationNote": "Breakfast included for room guests; non-resident guests welcome at published meal rates.",
            "imageUrl": "/src/assets/images/dining_aurelia_restaurant_1795429826616.jpg",
            "imageAlt": "The Grandora Hotel restaurant dining room and buffet service setup"
        },
        {
            "id": "room-service",
            "name": "24-Hour Room Service",
            "type": "In-Room Dining",
            "cuisine": "Multi-Cuisine Meals, Light Fare & Night Menu",
            "description": "In-room dining delivered directly to guestrooms 24 hours a day, with a limited menu operating after 11:00 PM.",
            "dietaryNote": "Room service orders carry a 10% service charge.",
            "timings": [
                {"service": "Full Room Service Menu", "hours": "06:00 – 23:00", "days": "Daily", "confirmed": True},
                {"service": "Limited Late-Night Menu", "hours": "23:00 – 06:00", "days": "Daily", "confirmed": True}
            ],
            "highlights": [
                "24 hours a day room service delivery",
                "10% service charge applied to all room service orders",
                "Hot tea, coffee, bottled water, and meals delivered to your door"
            ],
            "reservationNote": "Dial 0 from your in-room telephone to place orders.",
            "imageUrl": "/src/assets/images/room_deluxe_king_1795429826585.jpg",
            "imageAlt": "The Grandora Hotel in-room dining service presentation"
        }
    ],
    "policies": [
        {
            "id": "policy-checkin-checkout",
            "category": "check-in",
            "title": "Standard Check-In & Check-Out Schedule",
            "summary": "Standard check-in from 2:00 PM (14:00) and check-out by 11:00 AM (11:00).",
            "statusType": "published",
            "statusText": "Official Hotel Policy",
            "details": [
                "Standard Check-In Time: 2:00 PM (14:00 local time). Front desk operates 24 hours a day.",
                "Standard Check-Out Time: 11:00 AM (11:00 local time).",
                "Early Check-In (subject to availability): 10:00 AM to 2:00 PM is charged at 25% of one night’s rate; before 10:00 AM is charged at 50% of one night’s rate.",
                "Late Check-Out (subject to availability): 11:00 AM to 2:00 PM is charged at 25% of one night’s rate; 2:00 PM to 6:00 PM is charged at 50% of one night’s rate; after 6:00 PM a full night is charged."
            ]
        },
        {
            "id": "policy-booking",
            "category": "booking",
            "title": "Booking Deposit, Rates & Pricing Status",
            "summary": "One night booking deposit required; rates exclude GST and are pending written management approval.",
            "statusType": "estimate",
            "statusText": "Published Indicative Rates",
            "details": [
                "Booking Deposit: One night’s rate of the booked room is taken at booking and adjusted in the final bill.",
                "Payment Methods: Cash, credit/debit card, UPI or bank transfer accepted.",
                "Security Deposit: None required. Only the booking deposit applies.",
                "Published Nightly Rates: Deluxe ₹3,000, Premium ₹4,000, Executive Suite ₹6,000, Luxury Suite ₹8,000, Family Room ₹5,000. All rates exclude GST.",
                "Status of Rates: Described as indicative until final pricing is approved by management. Confirm final rate and availability with front desk.",
                "Discounts: Long stay (3+ nights: 10%), Advance booking (30+ days: 5%), Group booking (5+ rooms: 12%). Whether offers can be combined is Pending Confirmation."
            ]
        },
        {
            "id": "policy-cancellation",
            "category": "cancellation",
            "title": "Cancellation, No-Show & Refund Policy",
            "summary": "Free cancellation up to 48 hours prior to check-in; one night fee within 48 hours.",
            "statusType": "published",
            "statusText": "Official Cancellation Rule",
            "details": [
                "Free Cancellation: Up to 48 hours before check-in date/time.",
                "Late Cancellation: Cancellations made within 48 hours of check-in incur a fee equal to one night’s room rate.",
                "No-Show: The full first night’s rate is charged for failure to arrive.",
                "Refund Processing: Eligible refunds are returned to the original payment method within 7 working days."
            ]
        },
        {
            "id": "policy-visitor",
            "category": "visitor",
            "title": "Guest Rules, Visitors & Smoking Policy",
            "summary": "Government photo ID required; visitors restricted to lobby/restaurant and barred from rooms after 10:00 PM.",
            "statusType": "published",
            "statusText": "Guest Policy",
            "details": [
                "Identification: Valid government photo ID is required. Foreign guests must present a valid passport and visa.",
                "Visitor Rules: Visitors are allowed in the lobby and restaurant only and must register. Visitors are not allowed in rooms after 10:00 PM. (Whether visitors may enter rooms at any time is Pending Confirmation; refer room visit inquiries to front desk).",
                "Smoking: Smoking is allowed only in designated areas. A cleaning fee applies for smoking in rooms (amount: Pending Confirmation).",
                "Pets: Pets are not allowed, except service animals.",
                "Damage: Guests are responsible for damage to hotel property. Illegal substances and weapons are strictly prohibited.",
                "Children & Extra Bed: Children under 5 years stay free using existing bedding. Extra bed costs ₹800 per night subject to availability and room maximum."
            ]
        },
        {
            "id": "policy-transportation",
            "category": "transportation",
            "title": "Location, Distances & Transport Support",
            "summary": "Situated near NIST in Golanthara, Brahmapur (Berhampur); rail station ~15 km, airport ~170 km.",
            "statusType": "pending",
            "statusText": "Distance Approximate (P45)",
            "details": [
                "Berhampur (Brahmapur) Railway Station: Approximately 15 km away. Taxi costs about ₹400 to ₹600.",
                "Berhampur (Brahmapur) Bus Stand: Approximately 15 km away.",
                "Biju Patnaik International Airport (Bhubaneswar): Approximately 170 km (3.5 to 4 hours by road). Airport pick-up/drop arranged on request with advance notice.",
                "Nearest Hospital: MKCG Medical College & Hospital, approximately 15 km away.",
                "Emergency Numbers: Police 100, Fire 101, Ambulance 102, National Emergency 112, Hotel Front Desk 9692229676."
            ]
        },
        {
            "id": "policy-faq",
            "category": "faq",
            "title": "Frequently Asked Questions (Summaries)",
            "summary": "Direct answers to core questions from Section 11 of the knowledge base.",
            "details": [
                "What is the hotel address? Institute Park, Pallur Hills, Golanthara, NIST, Brahmapur (Berhampur), Manikapur, Odisha 761008, India. (Official postal formatting is Pending Confirmation).",
                "What is the phone number? 9692229676, staffed 24 hours a day.",
                "Is breakfast included? Yes, a buffet breakfast is included in the room rate for all five room categories.",
                "Is Wi-Fi free in my room? Free Wi-Fi is included in the Executive Suite, Luxury Suite, and Family Room. Wi-Fi options for Deluxe Room and Premium Room are Pending Confirmation.",
                "How much is an extra bed? ₹800 per night, subject to room maximums and availability.",
                "Are pets allowed? Pets are not allowed, except service animals."
            ]
        }
    ],
    "nearbyPlaces": [
        {
            "name": "National Institute of Science & Technology (NIST)",
            "distance": "Adjacent / Landmark",
            "travelTime": "Walking distance",
            "category": "Education & Landmark"
        },
        {
            "name": "Berhampur (Brahmapur) Railway Station",
            "distance": "About 15 km",
            "travelTime": "30–40 min by taxi (₹400–₹600)",
            "category": "Rail Transit"
        },
        {
            "name": "Berhampur Bus Stand",
            "distance": "About 15 km",
            "travelTime": "30–40 min by road",
            "category": "Bus Terminal"
        },
        {
            "name": "MKCG Medical College & Hospital",
            "distance": "About 15 km",
            "travelTime": "30 min by road",
            "category": "Healthcare & Hospital"
        },
        {
            "name": "Biju Patnaik International Airport, Bhubaneswar",
            "distance": "About 170 km",
            "travelTime": "3.5 to 4 hours by road",
            "category": "Airport"
        }
    ],
    "gallery": [
        {
            "id": "gal-atrium",
            "title": "Grand Atrium & Reception",
            "category": "Architecture",
            "caption": "The Grandora Hotel welcoming lobby and reception atrium.",
            "imageUrl": "/src/assets/images/hero_grandora_atrium_1795429865138.jpg",
            "imageAlt": "The Grandora Hotel grand atrium and reception lobby"
        },
        {
            "id": "gal-lobby",
            "title": "Lobby Lounge & Seating",
            "category": "Architecture",
            "caption": "Comfortable seating area for guests and registered visitors.",
            "imageUrl": "/src/assets/images/about_grandora_lobby_1795429826317.jpg",
            "imageAlt": "Lobby lounge with comfortable furnishings"
        },
        {
            "id": "gal-suite",
            "title": "Executive Suite Interior",
            "category": "Suites",
            "caption": "Executive Suite featuring private living space and 1 King bed.",
            "imageUrl": "/src/assets/images/room_executive_suite_1795429827958.jpg",
            "imageAlt": "Executive Suite living area with sofa and modern amenities"
        },
        {
            "id": "gal-deluxe",
            "title": "Deluxe Room Accommodation",
            "category": "Suites",
            "caption": "Deluxe Room accommodation appointed with king bed and work desk.",
            "imageUrl": "/src/assets/images/room_deluxe_king_1795429826585.jpg",
            "imageAlt": "Deluxe Room with king bed, crisp linens and writing desk"
        },
        {
            "id": "gal-pool",
            "title": "Swimming Pool Facility",
            "category": "Wellness",
            "caption": "Guest swimming pool open daily from 7:00 AM to 8:00 PM.",
            "imageUrl": "/src/assets/images/facility_wellness_pool_1795429826371.jpg",
            "imageAlt": "Swimming pool facility available to hotel guests"
        },
        {
            "id": "gal-dining",
            "title": "Restaurant & Dining Area",
            "category": "Dining",
            "caption": "Hotel restaurant serving buffet breakfast, thalis, and dinner buffet.",
            "imageUrl": "/src/assets/images/dining_aurelia_restaurant_1795429826616.jpg",
            "imageAlt": "Hotel dining room and buffet presentation area"
        }
    ]
}


@router.get("/hotel-info")
async def get_hotel_info():
    """Returns official Grandora Hotel profile, rooms, dining, facilities, and policies."""
    return OFFICIAL_HOTEL_INFO
