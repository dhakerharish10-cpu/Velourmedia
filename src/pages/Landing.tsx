import { useState } from 'react';
import { Navbar } from '../components/Navbar';
import { TrendingContent } from '../components/TrendingContent';
import {
  ArrowRight,
  Image as ImageIcon,
  Video,
  FileText,
  ChevronDown,
  Layers,
  Download,
  ShieldCheck,
  CreditCard,
  Mail,
} from 'lucide-react';

interface LandingProps {
  onNavigate: (path: string) => void;
}

export function Landing({ onNavigate }: LandingProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const toggleFaq = (idx: number) => {
    setOpenFaq(openFaq === idx ? null : idx);
  };

  const productCategories = [
    {
      icon: ImageIcon,
      accent: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
      title: '4K Photography Sets',
      specs: 'High-resolution JPEG & RAW exports · SFW',
      description:
        'Original studio, architectural, and editorial photography collections produced in-house by Velour Media LLC.',
      priceRange: 'From $15 USD',
    },
    {
      icon: Video,
      accent: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
      title: '4K Video & Motion Assets',
      specs: '4K MP4 / MOV · 60fps b-roll & transitions',
      description:
        'Clean, high-bitrate footage packs, cinematic b-roll clips, and color-graded video assets ready for editing workflows.',
      priceRange: 'From $24 USD',
    },
    {
      icon: Layers,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      title: 'Editing Presets & Audio Stems',
      specs: 'Lightroom presets, LUTs & WAV sound packs',
      description:
        'Downloadable color grading LUTs, photo presets, and clean ambient audio stems built for video editors and designers.',
      priceRange: 'From $12 USD',
    },
    {
      icon: FileText,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
      title: 'Digital Guides & Project Templates',
      specs: 'PDF guides & structured starter kits',
      description:
        'Step-by-step creative workflow playbooks, editing guides, and coding templates delivered instantly upon checkout.',
      priceRange: 'From $15 USD',
    },
  ];

  const faqs = [
    {
      q: 'What products does Velour Media LLC sell?',
      a: 'Velour Media LLC is a single-seller digital goods store offering original, in-house produced Safe-for-Work (SFW) digital photography sets, 4K video assets, audio stems, editing presets, and digital guides.',
    },
    {
      q: 'How do I receive my files after purchasing?',
      a: 'All products are delivered electronically via instant digital download immediately upon payment confirmation. No physical shipping is required.',
    },
    {
      q: 'How are payments processed and what appears on my statement?',
      a: 'All prices are listed in US Dollars (USD) as one-time purchases. Payments are securely processed via Stripe, and charges appear on your bank or card statement as "VELOUR MEDIA".',
    },
    {
      q: 'What license is included with a purchase?',
      a: 'Each purchase grants a personal, non-exclusive, non-transferable license to download and use the files. Reselling or publicly redistributing the digital files is prohibited.',
    },
    {
      q: 'What is your refund policy?',
      a: 'Because digital files cannot be returned once accessed, sales are generally final after download. However, we provide a replacement or full refund within 7 days for duplicate charges, corrupted/incomplete files, or delivery issues. Email support@velourmedia.site for assistance.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 selection:bg-indigo-500 selection:text-white">
      <Navbar onNavigate={onNavigate} currentPath="" />

      {/* ---------------- 01. HERO SECTION ---------------- */}
      <section className="relative overflow-hidden pt-28 pb-20 px-4 sm:px-6 lg:px-8 border-b border-zinc-900">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[500px] bg-gradient-to-b from-indigo-500/15 via-purple-500/5 to-transparent rounded-full blur-[140px] pointer-events-none" />

        <div className="max-w-5xl mx-auto text-center relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-zinc-900/90 border border-zinc-800 text-xs font-medium text-zinc-300 mb-6 shadow-inner">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Original SFW Digital Media Store · Velour Media LLC
          </div>

          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white mb-6 leading-[1.1]">
            High-resolution digital assets.{' '}
            <span className="bg-gradient-to-r from-indigo-400 via-purple-300 to-emerald-300 bg-clip-text text-transparent">
              Instant download.
            </span>
          </h1>

          <p className="text-base sm:text-xl text-zinc-400 max-w-2xl mx-auto mb-10 leading-relaxed font-normal">
            In-house produced Safe-for-Work (SFW) photography sets, 4K video assets, editing presets, and creative guides sold directly by Velour Media LLC with one-time USD checkout.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href="#catalog"
              className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-all shadow-xl shadow-indigo-600/30 flex items-center justify-center gap-2"
            >
              Browse Digital Catalog <ArrowRight size={18} />
            </a>

            <button
              onClick={() => onNavigate('support')}
              className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-semibold transition-all flex items-center justify-center gap-2"
            >
              <Mail size={16} /> Customer Support
            </button>
          </div>

          {/* Trust & Delivery Highlights */}
          <div className="mt-12 flex flex-wrap items-center justify-center gap-3 text-xs text-zinc-300">
            <div className="px-4 py-2 rounded-full bg-zinc-900/90 border border-zinc-800 flex items-center gap-2">
              <Download size={14} className="text-emerald-400" /> Instant Digital Download
            </div>
            <div className="px-4 py-2 rounded-full bg-zinc-900/90 border border-zinc-800 flex items-center gap-2">
              <CreditCard size={14} className="text-indigo-400" /> One-Time USD Checkout via Stripe
            </div>
            <div className="px-4 py-2 rounded-full bg-zinc-900/90 border border-zinc-800 flex items-center gap-2">
              <ShieldCheck size={14} className="text-purple-400" /> 100% Original SFW Catalog
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- 02. PUBLIC DIGITAL STOREFRONT CATALOG ---------------- */}
      <div id="catalog" className="border-b border-zinc-900">
        <TrendingContent onNavigate={onNavigate} />
      </div>

      {/* ---------------- 03. WHAT WE PRODUCE (IN-HOUSE CATEGORIES) ---------------- */}
      <section className="py-20 px-4 sm:px-6 max-w-6xl mx-auto border-b border-zinc-900">
        <div className="text-center mb-14">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">
            In-House Digital Products
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Curated SFW packs built for creators &amp; editors.
          </h2>
          <p className="text-sm sm:text-base text-zinc-400 mt-3 max-w-xl mx-auto">
            Every asset on velourmedia.site is created and sold directly by Velour Media LLC—no subscriptions, clear USD pricing, and immediate download access.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {productCategories.map((cat) => {
            const Icon = cat.icon;
            return (
              <div
                key={cat.title}
                className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 p-6 flex flex-col justify-between"
              >
                <div>
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center mb-4 ${cat.accent}`}
                  >
                    <Icon size={18} />
                  </div>
                  <h3 className="text-base font-bold text-white mb-1">{cat.title}</h3>
                  <p className="text-[11px] font-mono text-zinc-500 mb-3">{cat.specs}</p>
                  <p className="text-xs text-zinc-400 leading-relaxed">{cat.description}</p>
                </div>
                <div className="mt-5 pt-3 border-t border-zinc-800/70 flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">{cat.priceRange}</span>
                  <span className="text-emerald-400 font-medium">Instant Download</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------------- 04. HOW PURCHASING WORKS ---------------- */}
      <section id="how-it-works" className="py-20 px-4 sm:px-6 max-w-6xl mx-auto border-b border-zinc-900">
        <div className="text-center mb-14">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">
            Simple Digital Fulfillment
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            How purchasing works.
          </h2>
          <p className="text-sm sm:text-base text-zinc-400 mt-2 max-w-lg mx-auto">
            Transparent one-time USD checkout with immediate electronic delivery.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 p-7">
            <span className="text-xs font-mono font-bold text-indigo-400 tracking-wider">
              01 SELECT
            </span>
            <h3 className="text-xl font-bold text-white mt-3 mb-2">Choose a digital pack</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Browse our open catalog with full item details, file formats, resolution specifications, and transparent USD pricing before checkout.
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 p-7">
            <span className="text-xs font-mono font-bold text-purple-400 tracking-wider">
              02 CHECKOUT
            </span>
            <h3 className="text-xl font-bold text-white mt-3 mb-2">Secure Stripe payment</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Complete a one-time payment securely through Stripe. Your card details are never stored on our servers, and charges appear as{' '}
              <span className="text-zinc-200 font-mono font-semibold">VELOUR MEDIA</span>.
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 p-7">
            <span className="text-xs font-mono font-bold text-emerald-400 tracking-wider">
              03 DOWNLOAD
            </span>
            <h3 className="text-xl font-bold text-white mt-3 mb-2">Instant digital access</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Once payment is confirmed, your high-resolution digital files unlock immediately for direct download—backed by email support at support@velourmedia.site.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- 05. FAQ SECTION ---------------- */}
      <section id="faq" className="py-20 px-4 sm:px-6 max-w-4xl mx-auto">
        <div className="text-center mb-12">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">FAQ</p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Frequently asked questions.
          </h2>
          <p className="text-sm sm:text-base text-zinc-400 mt-2">
            Everything you need to know about our digital products, delivery, and billing.
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 overflow-hidden transition-all"
            >
              <button
                onClick={() => toggleFaq(idx)}
                className="w-full p-5 text-left flex items-center justify-between text-sm sm:text-base font-semibold text-white hover:text-indigo-300 transition-colors"
              >
                <span>{faq.q}</span>
                <ChevronDown
                  size={18}
                  className={`text-zinc-500 shrink-0 ml-4 transition-transform duration-200 ${
                    openFaq === idx ? 'rotate-180 text-indigo-400' : ''
                  }`}
                />
              </button>
              {openFaq === idx && (
                <div className="px-5 pb-5 pt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed border-t border-zinc-800/40">
                  {faq.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- 06. FOOTER ---------------- */}
      <footer className="py-14 px-4 sm:px-6 border-t border-zinc-900 bg-black/60 text-xs">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-10 mb-10">
          {/* Brand Col */}
          <div className="space-y-3">
            <span className="text-lg font-black tracking-tight text-white">Velour Media LLC</span>
            <p className="text-zinc-500 leading-relaxed">
              Single-seller Safe-for-Work (SFW) digital media store offering original photography sets, 4K video assets, editing presets, and creative guides.
            </p>
            <div className="flex items-center gap-2 text-emerald-400 text-[11px] font-medium pt-1">
              <ShieldCheck size={14} /> Instant Digital Download · Stripe Checkout
            </div>
          </div>

          {/* Store Navigation */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-3 font-semibold">
              Store
            </p>
            <ul className="space-y-2 text-zinc-500">
              <li>
                <a href="#catalog" className="hover:text-zinc-300">
                  Digital Catalog
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-zinc-300">
                  How It Works
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:text-zinc-300">
                  FAQ
                </a>
              </li>
              <li>
                <button onClick={() => onNavigate('support')} className="hover:text-zinc-300">
                  Contact Us
                </button>
              </li>
            </ul>
          </div>

          {/* Legal Policies */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-3 font-semibold">
              Legal &amp; Policies
            </p>
            <ul className="space-y-2 text-zinc-500">
              <li>
                <button onClick={() => onNavigate('terms')} className="hover:text-emerald-400">
                  Terms of Service
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('privacy')} className="hover:text-emerald-400">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('refund')} className="hover:text-emerald-400">
                  Refund &amp; Cancellation Policy
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('complaints')} className="hover:text-emerald-400">
                  SFW Content &amp; IP Policy
                </button>
              </li>
            </ul>
          </div>

          {/* Business Support */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-3 font-semibold">
              Customer Support
            </p>
            <ul className="space-y-2 text-zinc-500">
              <li>
                <a
                  href="mailto:support@velourmedia.site"
                  className="text-indigo-400 hover:text-indigo-300 underline font-medium"
                >
                  support@velourmedia.site
                </a>
              </li>
              <li className="text-[11px] text-zinc-500">
                Statement Descriptor: <span className="font-mono text-zinc-300">VELOUR MEDIA</span>
              </li>
              <li className="text-[11px] text-zinc-600">
                Digital products delivered instantly upon payment confirmation.
              </li>
            </ul>
          </div>
        </div>

        <div className="max-w-6xl mx-auto pt-6 border-t border-zinc-900/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-zinc-500 text-[11px]">
          <div className="space-y-0.5">
            <p className="font-semibold text-zinc-400">Velour Media LLC</p>
            <p>30 N Gould St, Ste N, Sheridan, WY 82801, United States | support@velourmedia.site</p>
          </div>
          <p>© 2026 Velour Media LLC. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
