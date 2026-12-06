export interface SampleRequest {
  id: string;
  title: string;
  domain: string;
  complexity: 'Vague' | 'Partially Specified' | 'Mixed Signals';
  summary: string;
  vagueCues: string[];
  requestText: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'restaurant-website',
    title: 'Restaurant Website & Online Ordering',
    domain: 'Hospitality / Web',
    complexity: 'Vague',
    summary: 'Classic hospitality brief mixing real functional needs with subjective style and an undefined rush deadline.',
    vagueCues: ['modern', 'premium', 'as soon as possible'],
    requestText:
      'I need a modern website for my restaurant. It should have online ordering, show our menu and look premium. I want it ready as soon as possible.',
  },
  {
    id: 'clothing-ecommerce',
    title: 'Clothing Brand E-Commerce Store',
    domain: 'E-Commerce',
    complexity: 'Partially Specified',
    summary: 'Core commerce pillars are stated, but payment gateways, inventory rules, shipping, and admin capabilities remain open.',
    vagueCues: ['simple admin dashboard', 'fast', 'mobile-friendly'],
    requestText:
      'We want an online store for our clothing brand with payments, product listings and a simple admin dashboard. It should be fast and mobile-friendly.',
  },
  {
    id: 'college-event-app',
    title: 'College Fest & Event Management App',
    domain: 'Education / Mobile & Web',
    complexity: 'Mixed Signals',
    summary: 'Student committee request with optional/conditional features and an explicit exclusion alongside missing technical details.',
    vagueCues: ['user-friendly', 'maybe add', 'low budget'],
    requestText:
      'We are organizing our annual college tech fest next month and need a user-friendly app where students can register for events, view the schedule, and get QR passes. We do not need online payment, just registration confirmation. Maybe add live leaderboard updates if there is time. Budget is very limited.',
  },
  {
    id: 'healthcare-appointments',
    title: 'Clinic Appointment Booking System',
    domain: 'Healthcare',
    complexity: 'Partially Specified',
    summary: 'Medical clinic booking request missing critical privacy, calendar sync, notification, and doctor-role specifications.',
    vagueCues: ['clean interface', 'secure platform', 'soon'],
    requestText:
      'Our dental clinic needs an appointment booking system with a clean interface so patients can book slots with our three doctors and receive reminders. It needs to be a secure platform and also let our receptionist manage daily schedules. Hoping to launch soon.',
  },
  {
    id: 'ai-travel-planner',
    title: 'AI-Powered Travel Itinerary Planner',
    domain: 'AI / Travel SaaS',
    complexity: 'Vague',
    summary: 'Ambitious AI product request referencing broad consumer benchmarks without defining data sources, pricing model, or MVP scope.',
    vagueCues: ['smart recommendations', 'seamless experience', 'if budget allows'],
    requestText:
      'Build an AI-powered travel planner web app that generates personalized day-by-day trip itineraries based on destination and interests. Users should be able to save trips and share them with friends. It should give smart recommendations with a seamless experience. If the budget allows, add flight and hotel booking links too.',
  },
  {
    id: 'inventory-management',
    title: 'Small Business Inventory Management',
    domain: 'Business Operations',
    complexity: 'Mixed Signals',
    summary: 'Retail hardware store operations brief stating key inventory workflows while leaving hardware integration, hosting, and migration unspecified.',
    vagueCues: ['basic reports', 'affordable', 'easy for staff'],
    requestText:
      'I run two local hardware shops and need an affordable inventory management system to track stock levels, log supplier purchases, and get low-stock alerts. It should generate basic reports and be easy for staff to use on tablets. We do not need accounting or payroll modules.',
  },
];

/**
 * Clearly labeled illustrative preview shown on the Home page.
 * Based on the worked example from Team NEXORA's Round 1 proposal.
 * Never presented as a live AI response.
 */
export const HOME_ILLUSTRATIVE_DEMO = {
  label: 'Illustrative Example (Not a live AI run)',
  requestExcerpt:
    '"Hi! We are starting an organic juice shop and need a website. It should look modern and show our products, and people should be able to order easily. Logo is ready. We want it live before the festival season. Budget is limited. Maybe add Instagram too if it\'s simple."',
  confirmed: [
    {
      id: 'C1',
      title: 'Website for an organic juice shop',
      quote: 'starting an organic juice shop and need a website',
    },
    {
      id: 'C2',
      title: 'Product showcase on website',
      quote: 'show our products',
    },
    {
      id: 'C3',
      title: 'Customer ordering capability',
      quote: 'people should be able to order',
    },
  ],
  unclear: [
    {
      id: 'U1',
      title: 'Subjective visual style ("modern")',
      quote: 'look modern',
      note: 'No visual references or brand guidelines provided.',
    },
    {
      id: 'U2',
      title: 'Undefined deadline ("before the festival season")',
      quote: 'before the festival season',
      note: 'Exact festival and target launch date are not stated.',
    },
    {
      id: 'U3',
      title: 'Optional / conditional Instagram feature',
      quote: "Maybe add Instagram too if it's simple",
      note: 'Conditional phrasing cannot be treated as a confirmed commitment.',
    },
  ],
  missing: [
    { id: 'M1', title: 'Exact budget range & payment method', priority: 'High' as const },
    { id: 'M2', title: 'Target audience, delivery area & languages', priority: 'Medium' as const },
    { id: 'M3', title: 'Domain, hosting & post-launch maintenance', priority: 'Medium' as const },
  ],
  questions: [
    {
      priority: 'High' as const,
      text: 'By what exact date should the site be live, and which festival are you targeting?',
    },
    {
      priority: 'High' as const,
      text: 'How should customers order: simple order form, WhatsApp message, or full online payment checkout?',
    },
  ],
};
