import { useEffect, useState } from 'react';
import { useHashRoute, parseRoute } from '../lib/router';
import {
  ArrowLeft,
  Search,
  ArrowUpRight,
  Lock,
  ShoppingBag,
  RotateCcw,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';

interface LegalCenterProps {
  onNavigate?: (path: string) => void;
}

type DocumentKey = 'terms' | 'privacy' | 'refund' | 'content-policy';

interface PolicyDocData {
  title: string;
  subtitle: string;
  glance: string;
  sections: { heading: string; body: string[] }[];
}

const DOCS_DATA: Record<DocumentKey, PolicyDocData> = {
  terms: {
    title: 'Terms of Service',
    subtitle: 'Terms governing digital product purchases, licensing, pricing, and use of velourmedia.site.',
    glance:
      'velourmedia.site is operated solely by Velour Media LLC as a single-seller Safe-for-Work (SFW) digital goods store. Purchasing a product grants you a personal, non-transferable license with instant digital delivery.',
    sections: [
      {
        heading: '1. Single-Seller Digital Goods',
        body: [
          'Welcome to velourmedia.site, operated by Velour Media LLC ("we", "us", "our"), a Wyoming limited liability company located at 30 N Gould St, Ste N, Sheridan, WY 82801, United States.',
          'All products offered on this website are original, in-house produced Safe-for-Work (SFW) digital goods—such as photography sets, 4K video assets, audio stems, editing presets, and digital guides—sold directly by Velour Media LLC.',
        ],
      },
      {
        heading: '2. Pricing, Billing & Payment Security',
        body: [
          'All prices are listed in US Dollars (USD) as one-time purchases unless explicitly stated otherwise on the product page.',
          'Payments are processed securely via Stripe. Charges appear on your bank or credit card statement as "VELOUR MEDIA".',
          'By completing checkout, you authorize the exact total displayed at checkout, including any applicable taxes.',
        ],
      },
      {
        heading: '3. Instant Digital Delivery',
        body: [
          'Digital products are delivered electronically via instant download link or account library access immediately upon successful payment confirmation.',
          'If you do not receive access after payment confirmation, contact support@velourmedia.site with your purchase email and order reference so we can restore access promptly.',
        ],
      },
      {
        heading: '4. License & Permitted Use',
        body: [
          'Purchasing a product grants you a limited, personal, non-exclusive, non-transferable license to download and use the digital files for personal, non-commercial use.',
          'You may not resell, redistribute, sublicense, share publicly, or claim authorship of the digital files.',
        ],
      },
      {
        heading: '5. Acceptable Content & Eligibility',
        body: [
          'All digital goods sold on velourmedia.site are strictly Safe-for-Work (SFW). You confirm that you are legally able to enter into a binding agreement and provide accurate checkout information.',
        ],
      },
      {
        heading: '6. Contact Information',
        body: [
          'For any questions regarding these Terms of Service, email support@velourmedia.site or write to Velour Media LLC, 30 N Gould St, Ste N, Sheridan, WY 82801, United States.',
        ],
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How Velour Media LLC collects, uses, and safeguards customer information on velourmedia.site.',
    glance:
      'We collect only the information needed to deliver your digital order and answer support requests. Card details are handled securely by Stripe and are never stored on our servers.',
    sections: [
      {
        heading: '1. Information We Collect',
        body: [
          'When you make a purchase or contact customer support, we collect only necessary details such as your name, email address, order reference, and billing country to deliver your digital files and provide support.',
          'Basic technical data (such as IP address, browser type, and access timestamps) may be logged automatically for security, fraud prevention, and delivery verification.',
        ],
      },
      {
        heading: '2. Payment Security',
        body: [
          'All payments on velourmedia.site are processed securely through Stripe. We never store, process, or have access to your full credit or debit card numbers or security codes on our servers.',
        ],
      },
      {
        heading: '3. How We Use Information',
        body: [
          'We use your information solely to process purchases, send order confirmations and digital download links, respond to support requests, prevent fraudulent transactions, and meet legal or accounting obligations.',
          'We do not sell, rent, or trade your personal information to third parties for marketing purposes.',
        ],
      },
      {
        heading: '4. Service Providers',
        body: [
          'We rely on trusted infrastructure providers for payment processing (Stripe), web hosting, database storage, and transactional email delivery. These providers access information only as needed to perform their services.',
        ],
      },
      {
        heading: '5. Data Rights & Contact',
        body: [
          'You may request access to, correction of, or deletion of your personal information at any time by emailing support@velourmedia.site or writing to Velour Media LLC, 30 N Gould St, Ste N, Sheridan, WY 82801, United States.',
        ],
      },
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    subtitle: 'When Velour Media LLC provides replacements or refunds for digital goods and how to submit a request.',
    glance:
      'Because digital files cannot be returned once downloaded, sales are generally final after download access. However, we offer a replacement or full refund within 7 days for duplicate charges, corrupted files, or delivery issues.',
    sections: [
      {
        heading: '1. Digital Goods Policy',
        body: [
          'All products sold on velourmedia.site are digital goods delivered via instant download upon payment confirmation. Because digital files cannot be returned once accessed, all sales are generally final after the download link has been accessed.',
        ],
      },
      {
        heading: '2. Eligible Refund or Replacement Cases (Within 7 Days)',
        body: [
          'We are happy to provide a replacement or full refund within 7 days of purchase in the following cases:',
          '• Duplicate Charge: You were accidentally charged more than once for the same order.',
          '• Defective or Misdescribed File: The downloaded file is corrupted, incomplete, or materially different from the product description, and our support team cannot resolve the issue.',
          '• Non-Delivery: You completed payment but did not receive access to your digital download.',
          'Nothing in this policy limits mandatory consumer rights under applicable law.',
        ],
      },
      {
        heading: '3. How to Request Assistance or a Refund',
        body: [
          'Email support@velourmedia.site within 7 days of purchase with your purchase email, order reference, and a brief description of the issue. Please do not include full card numbers or security codes in your email.',
        ],
      },
      {
        heading: '4. Review & Processing Time',
        body: [
          'We review all requests within 2 business days and reply via email. Approved refunds are issued back to your original payment method and typically appear within 5–10 business days depending on your bank or card issuer.',
        ],
      },
    ],
  },
  'content-policy': {
    title: 'SFW Content & Intellectual Property Policy',
    subtitle: 'Our commitment to Safe-for-Work digital products and intellectual property compliance.',
    glance:
      'Every product listed on velourmedia.site is strictly Safe-for-Work (SFW) and produced directly by Velour Media LLC. If you believe any content raises an issue, email support@velourmedia.site.',
    sections: [
      {
        heading: '1. Strictly Safe-for-Work (SFW) Standards',
        body: [
          'Velour Media LLC operates exclusively as an SFW digital media store. Sexually explicit, adult, violent, illegal, or infringing material is strictly prohibited and never sold on velourmedia.site.',
        ],
      },
      {
        heading: '2. Intellectual Property & Copyright Inquiries',
        body: [
          'All digital media packs, presets, photography sets, video assets, and written guides published on velourmedia.site are original works owned or properly licensed by Velour Media LLC.',
          'If you have a copyright inquiry or wish to report an issue regarding any listing on this site, please email support@velourmedia.site with the relevant page URL and supporting details. We review and respond to all inquiries within 2–5 business days.',
        ],
      },
    ],
  },
};

function getDocFromRoute(firstSegment: string | undefined): DocumentKey | null {
  if (firstSegment === 'terms') return 'terms';
  if (firstSegment === 'privacy') return 'privacy';
  if (firstSegment === 'refund' || firstSegment === 'refund-policy') return 'refund';
  if (firstSegment === 'complaints') return 'content-policy';
  return null;
}

export function LegalCenter({ onNavigate }: LegalCenterProps) {
  const { route } = useHashRoute();
  const { segments } = parseRoute(route);
  const firstSegment = segments[0];

  const [searchQuery, setSearchQuery] = useState('');
  const [activeDoc, setActiveDoc] = useState<DocumentKey | null>(() =>
    getDocFromRoute(firstSegment)
  );

  useEffect(() => {
    setActiveDoc(getDocFromRoute(firstSegment));
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [firstSegment]);

  const policies = [
    {
      key: 'terms' as DocumentKey,
      routePath: 'terms',
      title: 'Terms of Service',
      categoryLabel: 'STORE & LICENSING',
      icon: ShoppingBag,
      summary:
        'Single-seller digital goods terms, USD one-time pricing, Stripe billing descriptor, delivery, and personal license terms.',
    },
    {
      key: 'privacy' as DocumentKey,
      routePath: 'privacy',
      title: 'Privacy Policy',
      categoryLabel: 'DATA & SECURITY',
      icon: Lock,
      summary:
        'How Velour Media LLC handles customer email and order details, Stripe payment security, and data deletion requests.',
    },
    {
      key: 'refund' as DocumentKey,
      routePath: 'refund',
      title: 'Refund & Cancellation Policy',
      categoryLabel: 'ORDERS & REFUNDS',
      icon: RotateCcw,
      summary:
        '7-day refund and replacement policy for duplicate charges, corrupted files, or non-delivery issues.',
    },
    {
      key: 'content-policy' as DocumentKey,
      routePath: 'complaints',
      title: 'SFW Content & IP Policy',
      categoryLabel: 'COMPLIANCE',
      icon: ShieldCheck,
      summary:
        'Our strict Safe-for-Work standards for all in-house digital products and how to submit copyright inquiries.',
    },
  ];

  const filteredPolicies = policies.filter(
    (p) =>
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.summary.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const openDocument = (key: DocumentKey, routePath: string) => {
    setActiveDoc(key);
    if (onNavigate) onNavigate(routePath);
  };

  const backToHub = () => {
    setActiveDoc(null);
    if (onNavigate) onNavigate('legal');
  };

  if (activeDoc) {
    const doc = DOCS_DATA[activeDoc];
    return (
      <div className="min-h-screen bg-slate-950 text-zinc-200 py-12 px-4 sm:px-6 lg:px-8 selection:bg-emerald-500 selection:text-black">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <button
              onClick={backToHub}
              className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              <ArrowLeft size={16} /> All Policies
            </button>
            {onNavigate && (
              <button
                onClick={() => onNavigate('')}
                className="text-xs text-zinc-400 hover:text-white transition-colors"
              >
                Back to Store
              </button>
            )}
          </div>

          <article className="space-y-6">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-white">{doc.title}</h1>
            <p className="text-sm text-zinc-400">{doc.subtitle}</p>
            <p className="text-xs text-zinc-500 font-mono">Last Updated: December 2026</p>

            <div className="rounded-2xl bg-emerald-950/30 border border-emerald-500/30 p-5 mb-8">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1.5">
                AT A GLANCE
              </p>
              <p className="text-sm text-zinc-200 leading-relaxed">{doc.glance}</p>
            </div>

            <div className="space-y-8 text-sm leading-relaxed">
              {doc.sections.map((sec, i) => (
                <section key={i} className="space-y-3">
                  <h2 className="text-lg font-bold text-white">{sec.heading}</h2>
                  {sec.body.map((paragraph, pIdx) => (
                    <p key={pIdx} className="text-zinc-300 leading-relaxed">
                      {paragraph}
                    </p>
                  ))}
                </section>
              ))}

              <section className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-6 mt-8 space-y-1">
                <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-2">
                  STORE OPERATOR
                </h3>
                <p className="font-bold text-white">Velour Media LLC</p>
                <p className="text-xs text-zinc-400">
                  30 N Gould St, Ste N, Sheridan, WY 82801, United States
                </p>
                <p className="text-xs text-zinc-400">Website: https://velourmedia.site</p>
                <p className="text-xs text-zinc-400">
                  Support Email:{' '}
                  <a
                    href="mailto:support@velourmedia.site"
                    className="text-emerald-400 hover:underline"
                  >
                    support@velourmedia.site
                  </a>
                </p>
              </section>
            </div>
          </article>

          <div className="mt-14 pt-8 border-t border-zinc-800/80 flex items-center justify-between">
            <button
              onClick={backToHub}
              className="px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-sm font-semibold border border-zinc-800 transition-colors"
            >
              Back to all policies
            </button>
            <button
              onClick={() => onNavigate?.('support')}
              className="text-xs text-zinc-400 hover:text-emerald-400 transition-colors"
            >
              Questions? Contact Support
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-zinc-200 py-14 px-4 sm:px-6 lg:px-8 selection:bg-emerald-500 selection:text-black">
      <div className="max-w-4xl mx-auto">
        {onNavigate && (
          <button
            onClick={() => onNavigate('')}
            className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-emerald-400 transition-colors mb-8"
          >
            <ArrowLeft size={14} /> Back to Velour Media
          </button>
        )}

        <div className="mb-10">
          <p className="text-xs font-mono uppercase tracking-widest text-emerald-400 mb-2">
            velourmedia.site
          </p>
          <h1 className="text-4xl sm:text-5xl font-black text-white tracking-tight mb-4">
            Legal &amp; Policies
          </h1>
          <p className="text-base text-zinc-400 max-w-2xl leading-relaxed">
            Review the Terms of Service, Privacy Policy, Refund Policy, and SFW Content Policy that govern digital purchases on velourmedia.site.
          </p>
        </div>

        <div className="relative mb-8">
          <Search size={18} className="absolute left-4 top-3.5 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search policies or topics..."
            className="w-full rounded-2xl bg-zinc-900/70 border border-zinc-800 pl-11 pr-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>

        <div className="grid grid-cols-1 gap-4">
          {filteredPolicies.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.key}
                onClick={() => openDocument(p.key, p.routePath)}
                className="group cursor-pointer rounded-2xl bg-zinc-900/60 border border-zinc-800 hover:border-emerald-500/40 p-6 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-emerald-400">
                      <Icon size={16} />
                      <span>{p.categoryLabel}</span>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-400 group-hover:text-emerald-400 group-hover:border-emerald-500/40 transition-colors">
                      <ArrowUpRight size={16} />
                    </div>
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2 group-hover:text-emerald-400 transition-colors">
                    {p.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-2xl">
                    {p.summary}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-zinc-800/60 flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  Read policy{' '}
                  <ChevronRight
                    size={14}
                    className="group-hover:translate-x-1 transition-transform"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-16 pt-8 border-t border-zinc-900 text-xs text-zinc-500 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-zinc-400">Velour Media LLC</p>
            <p className="mt-0.5">30 N Gould St, Ste N, Sheridan, WY 82801, United States</p>
            <p className="mt-0.5">Support: support@velourmedia.site</p>
          </div>
          <p>© 2026 Velour Media LLC. All rights reserved.</p>
        </div>
      </div>
    </div>
  );
}
