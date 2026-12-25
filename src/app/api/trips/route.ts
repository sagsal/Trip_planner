import { countriesIn } from '@/lib/regions';
import { NextRequest, NextResponse } from 'next/server';
import { placeFields, safeImageUrl, safeWebUrl } from '@/lib/placeDetails';
import { enrichCitiesData } from '@/lib/placeEnrich';
import { cleanArrival, travelToStore } from '@/lib/travel';
import { cleanTripType } from '@/lib/regions';
import { prisma } from '@/lib/prisma';
import { requireUser, sessionUserId } from '@/lib/session';
import { sourceFromRequest } from '@/lib/channel';

// Set route runtime config to ensure proper timeout handling
export const maxDuration = 30; // 30 seconds max

// Mock data for now - we'll replace this with Prisma later
const mockTrips = [
  {
    id: '1',
    title: 'Singapore Adventure',
    description: 'Amazing trip to Singapore with family',
    startDate: '2024-01-15T00:00:00.000Zr',
    endDate: '2024-01-22T00:00:00.000Z',
    countries: '["Singapore"]',
    cities: '["Singapore"]',
    isPublic: true,
    createdAt: '2024-01-10T00:00:00.000Z',
    hotels: [
      { id: '1', name: 'Marina Bay Sands', location: 'Singapore', rating: 5, review: 'Amazing views and great service!', liked: true },
      { id: '2', name: 'Raffles Hotel', location: 'Singapore', rating: 4, review: 'Classic luxury hotel with great history', liked: true }
    ],
    restaurants: [
      { id: '1', name: 'Hawker Center', location: 'Singapore', rating: 5, review: 'Authentic local food at great prices', liked: true },
      { id: '2', name: 'Din Tai Fung', location: 'Singapore', rating: 4, review: 'Excellent dumplings and noodles', liked: true }
    ],
    activities: [
      { id: '1', name: 'Gardens by the Bay', location: 'Singapore', rating: 5, review: 'Beautiful gardens with amazing light show', liked: true },
      { id: '2', name: 'Universal Studios', location: 'Singapore', rating: 4, review: 'Fun theme park with great rides', liked: true }
    ],
    user: {
      id: '1',
      name: 'John Doe',
      email: 'john@example.com'
    }
  },
  {
    id: '2',
    title: 'Tokyo Exploration',
    description: 'First time visiting Japan - incredible experience!',
    startDate: '2024-02-10T00:00:00.000Z',
    endDate: '2024-02-17T00:00:00.000Z',
    countries: '["Japan"]',
    cities: '["Tokyo"]',
    isPublic: true,
    createdAt: '2024-02-05T00:00:00.000Z',
    hotels: [
      { id: '3', name: 'Park Hyatt Tokyo', location: 'Tokyo', rating: 5, review: 'Luxury hotel with amazing city views', liked: true }
    ],
    restaurants: [
      { id: '3', name: 'Sushi Dai', location: 'Tokyo', rating: 5, review: 'Best sushi I have ever had!', liked: true },
      { id: '4', name: 'Ramen Nagi', location: 'Tokyo', rating: 4, review: 'Authentic ramen experience', liked: true }
    ],
    activities: [
      { id: '3', name: 'Senso-ji Temple', location: 'Tokyo', rating: 5, review: 'Beautiful traditional temple', liked: true },
      { id: '4', name: 'Shibuya Crossing', location: 'Tokyo', rating: 4, review: 'Iconic busy intersection', liked: true }
    ],
    user: {
      id: '2',
      name: 'Jane Smith',
      email: 'jane@example.com'
    }
  },
  {
    id: '3',
    title: 'Parisian Romance',
    description: 'A magical week in the City of Light with my partner',
    startDate: '2024-03-05T00:00:00.000Z',
    endDate: '2024-03-12T00:00:00.000Z',
    countries: '["France"]',
    cities: '["Paris"]',
    isPublic: true,
    createdAt: '2024-02-28T00:00:00.000Z',
    hotels: [
      { id: '5', name: 'Hotel Ritz Paris', location: 'Paris', rating: 5, review: 'Absolutely luxurious and perfectly located', liked: true },
      { id: '6', name: 'Le Meurice', location: 'Paris', rating: 4, review: 'Beautiful hotel with excellent service', liked: true }
    ],
    restaurants: [
      { id: '5', name: 'L\'Ambroisie', location: 'Paris', rating: 5, review: 'Michelin-starred dining at its finest', liked: true },
      { id: '6', name: 'Café de Flore', location: 'Paris', rating: 4, review: 'Classic Parisian café experience', liked: true }
    ],
    activities: [
      { id: '5', name: 'Eiffel Tower', location: 'Paris', rating: 5, review: 'Iconic landmark with breathtaking views', liked: true },
      { id: '6', name: 'Louvre Museum', location: 'Paris', rating: 5, review: 'World-class art collection', liked: true }
    ],
    user: {
      id: '3',
      name: 'Marie Dubois',
      email: 'marie@example.com'
    }
  },
  {
    id: '4',
    title: 'London Calling',
    description: 'Exploring the rich history and culture of London',
    startDate: '2024-04-15T00:00:00.000Z',
    endDate: '2024-04-22T00:00:00.000Z',
    countries: '["United Kingdom"]',
    cities: '["London"]',
    isPublic: true,
    createdAt: '2024-04-10T00:00:00.000Z',
    hotels: [
      { id: '7', name: 'The Savoy', location: 'London', rating: 5, review: 'Historic luxury hotel with amazing Thames views', liked: true },
      { id: '8', name: 'Claridge\'s', location: 'London', rating: 4, review: 'Elegant and sophisticated', liked: true }
    ],
    restaurants: [
      { id: '7', name: 'Dishoom', location: 'London', rating: 5, review: 'Amazing Indian cuisine with great atmosphere', liked: true },
      { id: '8', name: 'The Wolseley', location: 'London', rating: 4, review: 'Classic British dining experience', liked: true }
    ],
    activities: [
      { id: '7', name: 'British Museum', location: 'London', rating: 5, review: 'Incredible collection of world artifacts', liked: true },
      { id: '8', name: 'Tower Bridge', location: 'London', rating: 4, review: 'Beautiful architecture and great views', liked: true }
    ],
    user: {
      id: '4',
      name: 'James Wilson',
      email: 'james@example.com'
    }
  },
  {
    id: '5',
    title: 'Barcelona Adventure',
    description: 'Discovering the vibrant culture and architecture of Barcelona',
    startDate: '2024-05-20T00:00:00.000Z',
    endDate: '2024-05-27T00:00:00.000Z',
    countries: '["Spain"]',
    cities: '["Barcelona"]',
    isPublic: true,
    createdAt: '2024-05-15T00:00:00.000Z',
    hotels: [
      { id: '9', name: 'Hotel Casa Fuster', location: 'Barcelona', rating: 5, review: 'Beautiful modernist hotel in perfect location', liked: true },
      { id: '10', name: 'El Palace Barcelona', location: 'Barcelona', rating: 4, review: 'Luxury with excellent service', liked: true }
    ],
    restaurants: [
      { id: '9', name: 'El Nacional', location: 'Barcelona', rating: 5, review: 'Amazing food hall with diverse options', liked: true },
      { id: '10', name: 'Tickets', location: 'Barcelona', rating: 5, review: 'Creative tapas and incredible experience', liked: true }
    ],
    activities: [
      { id: '9', name: 'Sagrada Familia', location: 'Barcelona', rating: 5, review: 'Gaudi\'s masterpiece is absolutely stunning', liked: true },
      { id: '10', name: 'Park Güell', location: 'Barcelona', rating: 4, review: 'Colorful and whimsical park with great views', liked: true }
    ],
    user: {
      id: '5',
      name: 'Carlos Rodriguez',
      email: 'carlos@example.com'
    }
  },
  {
    id: '6',
    title: 'Rome Eternal City',
    description: 'Walking through ancient history in the heart of Italy',
    startDate: '2024-06-10T00:00:00.000Z',
    endDate: '2024-06-17T00:00:00.000Z',
    countries: '["Italy"]',
    cities: '["Rome"]',
    isPublic: true,
    createdAt: '2024-06-05T00:00:00.000Z',
    hotels: [
      { id: '11', name: 'Hotel de Russie', location: 'Rome', rating: 5, review: 'Luxury hotel with beautiful garden', liked: true },
      { id: '12', name: 'The First Roma Arte', location: 'Rome', rating: 4, review: 'Modern hotel with great location', liked: true }
    ],
    restaurants: [
      { id: '11', name: 'Roscioli', location: 'Rome', rating: 5, review: 'Authentic Roman cuisine at its best', liked: true },
      { id: '12', name: 'Armando al Pantheon', location: 'Rome', rating: 4, review: 'Traditional trattoria near Pantheon', liked: true }
    ],
    activities: [
      { id: '11', name: 'Colosseum', location: 'Rome', rating: 5, review: 'Iconic ancient amphitheater, must-see', liked: true },
      { id: '12', name: 'Vatican Museums', location: 'Rome', rating: 5, review: 'Incredible art collection and Sistine Chapel', liked: true }
    ],
    user: {
      id: '6',
      name: 'Giulia Bianchi',
      email: 'giulia@example.com'
    }
  },
  {
    id: '7',
    title: 'Amsterdam Canals',
    description: 'Cycling through the beautiful canals and museums of Amsterdam',
    startDate: '2024-07-05T00:00:00.000Z',
    endDate: '2024-07-12T00:00:00.000Z',
    countries: '["Netherlands"]',
    cities: '["Amsterdam"]',
    isPublic: true,
    createdAt: '2024-06-30T00:00:00.000Z',
    hotels: [
      { id: '13', name: 'The Dylan Amsterdam', location: 'Amsterdam', rating: 5, review: 'Boutique hotel with canal views', liked: true },
      { id: '14', name: 'Hotel Pulitzer', location: 'Amsterdam', rating: 4, review: 'Unique hotel made of canal houses', liked: true }
    ],
    restaurants: [
      { id: '13', name: 'Restaurant de Kas', location: 'Amsterdam', rating: 5, review: 'Farm-to-table dining in greenhouse', liked: true },
      { id: '14', name: 'Café de Jaren', location: 'Amsterdam', rating: 4, review: 'Great canal-side dining', liked: true }
    ],
    activities: [
      { id: '13', name: 'Van Gogh Museum', location: 'Amsterdam', rating: 5, review: 'Amazing collection of Van Gogh\'s work', liked: true },
      { id: '14', name: 'Anne Frank House', location: 'Amsterdam', rating: 5, review: 'Moving and educational experience', liked: true }
    ],
    user: {
      id: '7',
      name: 'Pieter van der Berg',
      email: 'pieter@example.com'
    }
  },
  {
    id: '8',
    title: 'Sydney Harbor Views',
    description: 'Exploring the stunning harbor city of Sydney',
    startDate: '2024-08-15T00:00:00.000Z',
    endDate: '2024-08-22T00:00:00.000Z',
    countries: '["Australia"]',
    cities: '["Sydney"]',
    isPublic: true,
    createdAt: '2024-08-10T00:00:00.000Z',
    hotels: [
      { id: '15', name: 'Park Hyatt Sydney', location: 'Sydney', rating: 5, review: 'Perfect location with Opera House views', liked: true },
      { id: '16', name: 'The Langham Sydney', location: 'Sydney', rating: 4, review: 'Luxury hotel with excellent service', liked: true }
    ],
    restaurants: [
      { id: '15', name: 'Quay', location: 'Sydney', rating: 5, review: 'Fine dining with harbor views', liked: true },
      { id: '16', name: 'Bondi Beach Public Bar', location: 'Sydney', rating: 4, review: 'Great beachside dining', liked: true }
    ],
    activities: [
      { id: '15', name: 'Sydney Opera House', location: 'Sydney', rating: 5, review: 'Iconic architecture and great performances', liked: true },
      { id: '16', name: 'Bondi Beach', location: 'Sydney', rating: 4, review: 'Beautiful beach with great surf', liked: true }
    ],
    user: {
      id: '8',
      name: 'Sarah Thompson',
      email: 'sarah@example.com'
    }
  },
  {
    id: '9',
    title: 'Dubai Luxury',
    description: 'Experiencing the modern marvels of Dubai',
    startDate: '2024-09-10T00:00:00.000Z',
    endDate: '2024-09-17T00:00:00.000Z',
    countries: '["United Arab Emirates"]',
    cities: '["Dubai"]',
    isPublic: true,
    createdAt: '2024-09-05T00:00:00.000Z',
    hotels: [
      { id: '17', name: 'Burj Al Arab', location: 'Dubai', rating: 5, review: 'Iconic luxury hotel, truly spectacular', liked: true },
      { id: '18', name: 'Atlantis The Palm', location: 'Dubai', rating: 4, review: 'Amazing resort with great facilities', liked: true }
    ],
    restaurants: [
      { id: '17', name: 'Al Mahara', location: 'Dubai', rating: 5, review: 'Underwater dining experience', liked: true },
      { id: '18', name: 'Zuma Dubai', location: 'Dubai', rating: 4, review: 'Excellent Japanese cuisine', liked: true }
    ],
    activities: [
      { id: '17', name: 'Burj Khalifa', location: 'Dubai', rating: 5, review: 'Tallest building in the world, amazing views', liked: true },
      { id: '18', name: 'Dubai Mall', location: 'Dubai', rating: 4, review: 'Huge mall with great shopping and entertainment', liked: true }
    ],
    user: {
      id: '9',
      name: 'Ahmed Al-Rashid',
      email: 'ahmed@example.com'
    }
  },
  {
    id: '10',
    title: 'Bangkok Street Food',
    description: 'Discovering the vibrant street food scene of Bangkok',
    startDate: '2024-10-05T00:00:00.000Z',
    endDate: '2024-10-12T00:00:00.000Z',
    countries: '["Thailand"]',
    cities: '["Bangkok"]',
    isPublic: true,
    createdAt: '2024-09-30T00:00:00.000Z',
    hotels: [
      { id: '19', name: 'The Siam', location: 'Bangkok', rating: 5, review: 'Luxury riverside hotel with great service', liked: true },
      { id: '20', name: 'Mandarin Oriental Bangkok', location: 'Bangkok', rating: 4, review: 'Historic hotel with modern amenities', liked: true }
    ],
    restaurants: [
      { id: '19', name: 'Jay Fai', location: 'Bangkok', rating: 5, review: 'Michelin-starred street food, incredible', liked: true },
      { id: '20', name: 'Thip Samai', location: 'Bangkok', rating: 4, review: 'Best pad thai in Bangkok', liked: true }
    ],
    activities: [
      { id: '19', name: 'Grand Palace', location: 'Bangkok', rating: 5, review: 'Beautiful royal palace complex', liked: true },
      { id: '20', name: 'Chatuchak Weekend Market', location: 'Bangkok', rating: 4, review: 'Huge market with everything imaginable', liked: true }
    ],
    user: {
      id: '10',
      name: 'Niran Srisawat',
      email: 'niran@example.com'
    }
  },
  {
    id: '11',
    title: 'New York City Dreams',
    description: 'The city that never sleeps - exploring NYC',
    startDate: '2024-11-15T00:00:00.000Z',
    endDate: '2024-11-22T00:00:00.000Z',
    countries: '["United States"]',
    cities: '["New York"]',
    isPublic: true,
    createdAt: '2024-11-10T00:00:00.000Z',
    hotels: [
      { id: '21', name: 'The Plaza', location: 'New York', rating: 5, review: 'Iconic luxury hotel in perfect location', liked: true },
      { id: '22', name: 'The St. Regis New York', location: 'New York', rating: 4, review: 'Elegant hotel with excellent service', liked: true }
    ],
    restaurants: [
      { id: '21', name: 'Le Bernardin', location: 'New York', rating: 5, review: 'Exceptional seafood dining', liked: true },
      { id: '22', name: 'Katz\'s Delicatessen', location: 'New York', rating: 4, review: 'Classic NYC deli experience', liked: true }
    ],
    activities: [
      { id: '21', name: 'Central Park', location: 'New York', rating: 5, review: 'Beautiful park in the heart of the city', liked: true },
      { id: '22', name: 'Statue of Liberty', location: 'New York', rating: 4, review: 'Iconic symbol of freedom', liked: true }
    ],
    user: {
      id: '11',
      name: 'Michael Johnson',
      email: 'michael@example.com'
    }
  },
  {
    id: '12',
    title: 'Cape Town Safari',
    description: 'Wildlife and wine in beautiful South Africa',
    startDate: '2024-12-10T00:00:00.000Z',
    endDate: '2024-12-17T00:00:00.000Z',
    countries: '["South Africa"]',
    cities: '["Cape Town"]',
    isPublic: true,
    createdAt: '2024-12-05T00:00:00.000Z',
    hotels: [
      { id: '23', name: 'The Silo Hotel', location: 'Cape Town', rating: 5, review: 'Unique hotel with amazing harbor views', liked: true },
      { id: '24', name: 'One&Only Cape Town', location: 'Cape Town', rating: 4, review: 'Luxury resort with great facilities', liked: true }
    ],
    restaurants: [
      { id: '23', name: 'La Colombe', location: 'Cape Town', rating: 5, review: 'World-class fine dining experience', liked: true },
      { id: '24', name: 'Kloof Street House', location: 'Cape Town', rating: 4, review: 'Cozy restaurant with great atmosphere', liked: true }
    ],
    activities: [
      { id: '23', name: 'Table Mountain', location: 'Cape Town', rating: 5, review: 'Breathtaking views from the top', liked: true },
      { id: '24', name: 'Kirstenbosch Gardens', location: 'Cape Town', rating: 4, review: 'Beautiful botanical gardens', liked: true }
    ],
    user: {
      id: '12',
      name: 'Thabo Mthembu',
      email: 'thabo@example.com'
    }
  },
  {
    id: '13',
    title: 'Iceland Northern Lights',
    description: 'Chasing the aurora borealis in Iceland',
    startDate: '2024-01-20T00:00:00.000Z',
    endDate: '2024-01-27T00:00:00.000Z',
    countries: '["Iceland"]',
    cities: '["Reykjavik"]',
    isPublic: true,
    createdAt: '2024-01-15T00:00:00.000Z',
    hotels: [
      { id: '25', name: 'The Retreat at Blue Lagoon', location: 'Reykjavik', rating: 5, review: 'Luxury hotel with geothermal spa', liked: true },
      { id: '26', name: 'Hotel Borg', location: 'Reykjavik', rating: 4, review: 'Historic hotel in city center', liked: true }
    ],
    restaurants: [
      { id: '25', name: 'Dill Restaurant', location: 'Reykjavik', rating: 5, review: 'Michelin-starred Nordic cuisine', liked: true },
      { id: '26', name: 'Bæjarins Beztu Pylsur', location: 'Reykjavik', rating: 4, review: 'Famous hot dog stand', liked: true }
    ],
    activities: [
      { id: '25', name: 'Blue Lagoon', location: 'Reykjavik', rating: 5, review: 'Amazing geothermal spa experience', liked: true },
      { id: '26', name: 'Golden Circle Tour', location: 'Reykjavik', rating: 4, review: 'Beautiful waterfalls and geysers', liked: true }
    ],
    user: {
      id: '13',
      name: 'Erik Jonsson',
      email: 'erik@example.com'
    }
  }
];

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    console.log('POST /api/trips - Received request body:', JSON.stringify(body, null, 2));
    
    const { title, description, startDate, endDate, countries, cities, citiesData, userId, userName, userEmail, isDraft, coverImageUrl, region, travelInfo, tripType } = body;
    // Only accept cover photos served by this site's own photo route
    const safeCover = typeof coverImageUrl === 'string' && (coverImageUrl.startsWith('/api/places/photo?') || /^https:\/\/tripshare\.org\/p\/[a-z0-9]+\.jpg$/.test(coverImageUrl)) ? coverImageUrl : null;
    
    console.log('Extracted values:', {
      title: title ? `${title.substring(0, 50)}...` : 'missing',
      hasDescription: !!description,
      startDate,
      endDate,
      countries: typeof countries === 'string' ? countries.substring(0, 100) : countries,
      cities: typeof cities === 'string' ? cities.substring(0, 100) : cities,
      citiesDataLength: citiesData?.length || 0,
      userId: userId ? 'present' : 'missing',
      userName: userName ? 'present' : 'missing',
      userEmail: userEmail ? 'present' : 'missing',
      isDraft
    });

    // Validate required fields - drafts don't need dates
    // Countries can be a string (JSON) or array - check both cases
    let hasCountries = false;
    if (countries) {
      if (Array.isArray(countries)) {
        hasCountries = countries.length > 0 && countries.some(c => c && c.trim() !== '');
      } else if (typeof countries === 'string') {
        const trimmed = countries.trim();
        if (trimmed && trimmed !== '[]' && trimmed !== '""') {
          // Try to parse as JSON to check if it's a valid array with content
          try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
              hasCountries = parsed.length > 0 && parsed.some((c: any) => c && String(c).trim() !== '');
            } else if (typeof parsed === 'string') {
              hasCountries = parsed.trim() !== '';
            }
          } catch {
            // Not JSON, treat as plain string
            hasCountries = trimmed !== '';
          }
        }
      }
    }
    
    if (!title || !title.trim()) {
      const errorResponse = { error: 'Title is required' };
      console.error('Validation error:', errorResponse);
      return NextResponse.json(errorResponse, { status: 400 });
    }
    
    if (!hasCountries) {
      const errorResponse = { error: 'At least one country is required', received: countries };
      console.error('Validation error:', errorResponse);
      return NextResponse.json(errorResponse, { status: 400 });
    }

    // For non-draft trips, dates are required
    if (!isDraft && (!startDate || !endDate)) {
      const errorResponse = { error: 'Please choose the month, year and number of days for your trip.' };
      console.error('Validation error:', errorResponse);
      return NextResponse.json(errorResponse, { status: 400 });
    }

    // Validate user data
    const auth = requireUser(request, userId);
    if ('error' in auth) return auth.error;
    if (!userId || !userName || !userEmail) {
      const errorResponse = { error: 'User authentication required', received: { userId: !!userId, userName: !!userName, userEmail: !!userEmail } };
      console.error('Validation error:', errorResponse);
      return NextResponse.json(errorResponse, { status: 401 });
    }

    // Ensure user exists to satisfy FK constraint
    const userRecord = await prisma.user.findUnique({ where: { id: auth.userId } });
    if (!userRecord) return NextResponse.json({ error: 'Please sign in again.', signIn: true }, { status: 401 });

    // Log received data for debugging
    console.log('Received trip data:', {
      title,
      countries,
      cities,
      citiesDataLength: citiesData?.length || 0,
      isDraft,
      userId,
      userName
    });

    // Normalize countries - if it's already a JSON string, use it; otherwise stringify
    let countriesString: string;
    if (typeof countries === 'string') {
      // Already a string, use it directly (might be JSON string or plain string)
      try {
        // Try to parse to validate it's valid JSON
        JSON.parse(countries);
        countriesString = countries;
      } catch {
        // Not valid JSON, treat as plain string and wrap in array
        countriesString = JSON.stringify([countries]);
      }
    } else if (Array.isArray(countries)) {
      countriesString = JSON.stringify(countries);
    } else {
      countriesString = JSON.stringify([]);
    }

    // Normalize cities similarly
    let citiesString: string;
    if (typeof cities === 'string') {
      try {
        JSON.parse(cities);
        citiesString = cities;
      } catch {
        citiesString = JSON.stringify([cities]);
      }
    } else if (Array.isArray(cities)) {
      citiesString = JSON.stringify(cities);
    } else {
      citiesString = JSON.stringify([]);
    }

    // Look up a photo and Google Maps link for places that don't have one (bounded, ~10s max)
    await enrichCitiesData(citiesData || []);

    // Create trip in database with hierarchical structure
    // Handle both old structure (hotels/restaurants/activities arrays) and new structure (days array)
    const newTrip = await prisma.trip.create({
      data: {
        title,
        description: description || null,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        countries: countriesString,
        cities: citiesString,
        isPublic: isDraft ? false : true, // Drafts are always private
        isDraft: isDraft || false,
        coverImageUrl: safeCover,
        region: typeof region === 'string' && region.trim() ? region.trim().slice(0, 60) : null,
        travelInfo: travelToStore(travelInfo),
        tripType: cleanTripType(tripType),
        source: isDraft ? null : sourceFromRequest(request),
        userId: userRecord.id,
        cities_data: {
          create: (citiesData || []).map((cityData: any) => {
            // Handle new structure with days array - flatten restaurants and activities from all days
            let hotels = cityData.hotels || [];
            let restaurants = cityData.restaurants || [];
            let activities = cityData.activities || [];

            // If we have days array, flatten restaurants and activities from all days
            if (cityData.days && Array.isArray(cityData.days)) {
              restaurants = [];
              activities = [];
              cityData.days.forEach((day: any) => {
                if (day.restaurants && Array.isArray(day.restaurants)) {
                  restaurants.push(...day.restaurants.map((r: any) => ({ ...r, dayNumber: r.dayNumber ?? day.dayNumber })));
                }
                if (day.activities && Array.isArray(day.activities)) {
                  activities.push(...day.activities.map((a: any) => ({ ...a, dayNumber: a.dayNumber ?? day.dayNumber })));
                }
              });
            }

            return {
              name: cityData.name,
              country: cityData.country,
              numberOfDays: cityData.numberOfDays || 1,
              state: typeof cityData.state === 'string' && cityData.state.trim() ? cityData.state.trim().slice(0, 80) : null,
              area: typeof cityData.area === 'string' && cityData.area.trim() ? cityData.area.trim().slice(0, 80) : null,
              arrival: cleanArrival(cityData.arrival) ? JSON.stringify(cleanArrival(cityData.arrival)) : null,
              hotels: {
                create: hotels.map((hotel: any) => ({
                  name: hotel.name || '',
                  location: hotel.location || '',
                  rating: hotel.rating || null,
                  review: placeFields(hotel).review || null,
                  webUrl: safeWebUrl(placeFields(hotel).webUrl),
                  imageUrl: safeImageUrl(placeFields(hotel).imageUrl),
                  stayType: hotel.stayType === 'rental' ? 'rental' : null,
                  liked: hotel.liked ?? null
                }))
              },
              restaurants: {
                create: restaurants.map((restaurant: any) => ({
                  name: restaurant.name || '',
                  location: restaurant.location || '',
                  rating: restaurant.rating || null,
                  review: placeFields(restaurant).review || null,
                  webUrl: safeWebUrl(placeFields(restaurant).webUrl),
                  imageUrl: safeImageUrl(placeFields(restaurant).imageUrl),
                  liked: restaurant.liked ?? null,
                  dayNumber: Number.isInteger(Number(restaurant.dayNumber)) && Number(restaurant.dayNumber) > 0 ? Number(restaurant.dayNumber) : null
                }))
              },
              activities: {
                create: activities.map((activity: any) => ({
                  name: activity.name || '',
                  location: activity.location || '',
                  rating: activity.rating || null,
                  review: placeFields(activity).review || null,
                  webUrl: safeWebUrl(placeFields(activity).webUrl),
                  liked: activity.liked ?? null,
                  dayNumber: Number.isInteger(Number(activity.dayNumber)) && Number(activity.dayNumber) > 0 ? Number(activity.dayNumber) : null,
                  imageUrl: safeImageUrl(placeFields(activity).imageUrl)
                }))
              }
            };
          })
        }
      },
      include: {
        user: true,
        cities_data: {
          include: {
            hotels: true,
            restaurants: true,
            activities: true
          }
        }
      }
    });

    console.log('Trip created successfully:', newTrip.title, 'by user:', userName);

    return NextResponse.json(
      { 
        message: 'Trip created successfully',
        trip: newTrip
      },
      { status: 201 }
    );

  } catch (error) {
    console.error('Trip creation error:', error);
    // Log more details for debugging
    if (error instanceof Error) {
      console.error('Error details:', error.message);
      console.error('Error stack:', error.stack);
      // Log Prisma errors in detail
      if (error.message.includes('Prisma') || error.message.includes('prisma')) {
        console.error('Prisma error detected:', error);
      }
    }
    // Return more detailed error for debugging
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const errorDetails = {
      error: 'Internal server error',
      details: errorMessage,
      message: process.env.NODE_ENV === 'development' ? errorMessage : 'Failed to create trip. Please try again.'
    };
    console.error('Returning error response:', errorDetails);
    return NextResponse.json(
      errorDetails,
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1');
    // Increased default limit for better UX, but still paginated
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 50); // Max 50 per page
    const skip = (page - 1) * limit;
    const drafts = searchParams.get('drafts') === 'true';
    const publicOnly = searchParams.get('public') === 'true';
    const privateOnly = searchParams.get('private') === 'true';
    // Your own drafts and private trips come from the session, never from a user id in the address
    const userId = (drafts || privateOnly) ? sessionUserId(request) : searchParams.get('userId');
    if ((drafts || privateOnly) && !userId) return NextResponse.json({ error: 'Please sign in again.', signIn: true }, { status: 401 });

    // Build where clause
    let where: any = {};
    
    if (drafts) {
      // Get user's draft trips
      where.isDraft = true;
      if (userId) {
        where.userId = userId;
      }
    } else if (privateOnly) {
      // Get user's private finalized trips (isDraft: false, isPublic: false)
      where.isDraft = false;
      where.isPublic = false;
      if (userId) {
        where.userId = userId;
      }
    } else {
      // Public shared trips (not drafts); with userId, only that person's
      where.isPublic = true;
      where.isDraft = false;
      where.user = { blockedAt: null }; // blocked members' trips are hidden
      if (userId && searchParams.get('mine') === 'true') where.userId = userId;
    }

    // Search and filters, done in the database so every trip is found, not just the newest page
    const and: any[] = [];
    const q = (searchParams.get('q') || '').trim().slice(0, 100);
    if (q) {
      const words = q.split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
      for (const w of words) {
        and.push({
          OR: [
            { title: { contains: w } },
            { countries: { contains: w } },
            { region: { contains: w } },
            { tripType: { contains: w } },
            { description: { contains: w } },
            { cities_data: { some: { name: { contains: w } } } },
            { cities_data: { some: { state: { contains: w } } } },
            { cities_data: { some: { area: { contains: w } } } },
          ],
        });
      }
    }
    const country = (searchParams.get('country') || '').trim().slice(0, 80);
    if (country) and.push({ OR: [{ countries: { contains: `"${country}"` } }, { cities_data: { some: { country } } }] });
    const region = (searchParams.get('region') || '').trim().slice(0, 80);
    if (region) {
      // Older trips may have no region saved: match them by their countries too
      const inRegion = countriesIn(region).slice(0, 80);
      and.push({ OR: [{ region }, ...inRegion.map((c) => ({ countries: { contains: `"${c}"` } }))] });
    }
    const tripType = (searchParams.get('type') || '').trim().slice(0, 80);
    if (tripType) and.push({ tripType });
    if (!drafts && !privateOnly) {
      // Example/template trips are for suggestions only
      and.push({ NOT: { title: { contains: 'TEMPLATE' } } }, { NOT: { title: { contains: 'DATABASE:' } } });
    }
    if (and.length) where.AND = and;

    // Just the list of countries that have trips (for the Browse filter)
    if (searchParams.get('facets') === 'countries') {
      const rows = await prisma.trip.findMany({ where: { isPublic: true, isDraft: false }, select: { countries: true, region: true }, take: 20000 });
      const set = new Set<string>();
      for (const r of rows) {
        try {
          let v: any = JSON.parse(r.countries || '[]');
          if (typeof v === 'string') v = JSON.parse(v);
          if (Array.isArray(v)) v.forEach((c: any) => typeof c === 'string' && c.trim() && set.add(c.trim()));
        } catch {}
      }
      return NextResponse.json({ countries: Array.from(set).sort((a, b) => a.localeCompare(b)) });
    }

    // Fetch trips from database with timeout protection
    // Performance: Loading nested data (hotels, restaurants, activities) for listing pages
    // Consider optimizing by only loading counts for listing pages in the future
    const startTime = Date.now();
    
    try {
      const trips = await Promise.race([
        prisma.trip.findMany({
          where,
          include: {
            user: {
              select: {
                id: true
              }
            },
            cities_data: {
              include: {
                hotels: true,
                restaurants: true,
                activities: true
              }
            }
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit
        }),
        new Promise<never>((_, reject) => 
          setTimeout(() => reject(new Error('Database query timeout')), 25000)
        )
      ]);

      const queryTime = Date.now() - startTime;
      console.log(`Trips query completed in ${queryTime}ms`);

      const total = await Promise.race([
        prisma.trip.count({ where }),
        new Promise<never>((_, reject) => 
          setTimeout(() => reject(new Error('Count query timeout')), 5000)
        )
      ]);

      return NextResponse.json({
        trips,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      });
    } catch (queryError) {
      const queryTime = Date.now() - startTime;
      console.error(`Trips query failed after ${queryTime}ms:`, queryError);
      if (queryError instanceof Error && queryError.message.includes('timeout')) {
        return NextResponse.json(
          { error: 'Request timeout. The database query took too long.', trips: [] },
          { status: 408 }
        );
      }
      throw queryError;
    }

  } catch (error) {
    console.error('Trips fetch error:', error);
    // Log more details for debugging
    if (error instanceof Error) {
      console.error('Error details:', error.message);
      console.error('Error stack:', error.stack);
      // Log Prisma errors in detail
      if (error.message.includes('Prisma') || error.message.includes('prisma')) {
        console.error('Prisma error detected:', error);
      }
    }
    // Return more detailed error for debugging
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { 
        error: 'Internal server error',
        details: process.env.NODE_ENV === 'development' ? errorMessage : undefined
      },
      { status: 500 }
    );
  }
}
