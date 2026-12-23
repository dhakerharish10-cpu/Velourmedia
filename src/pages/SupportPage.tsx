import { useState } from 'react';
import {
  ArrowLeft,
  Mail,
  User,
  MessageSquare,
  Send,
  MapPin,
  Clock,
  ShieldCheck,
} from 'lucide-react';

interface SupportPageProps {
  onNavigate: (path: string) => void;
}

export function SupportPage({ onNavigate }: SupportPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('Order / Download Issue');
  const [message, setMessage] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(`[${category}] Support Request - ${name}`);
    const body = encodeURIComponent(
      `Name: ${name}\nEmail: ${email}\nCategory: ${category}\n\nMessage:\n${message}`
    );
    window.location.href = `mailto:support@velourmedia.site?subject=${subject}&body=${body}`;
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top navbar */}
      <header className="sticky top-0 z-40 bg-slate-950/85 backdrop-blur-md border-b border-zinc-800/70">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <button
            onClick={() => onNavigate('')}
            className="text-lg font-bold tracking-tight text-white hover:text-indigo-400 transition-colors"
          >
            Velour Media
          </button>
          <button
            onClick={() => onNavigate('')}
            className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft size={16} />
            Back to Store
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-12">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-3">
            <MessageSquare size={22} className="text-emerald-400" />
          </div>
          <h1 className="text-3xl font-extrabold text-white">Contact Us &amp; Support</h1>
          <p className="text-sm text-zinc-400 mt-2 max-w-lg mx-auto">
            Have a question about an order, digital download link, or billing? Reach out to the Velour Media LLC support team and we will respond within 24–48 business hours.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-6 items-start">
          {/* Contact Form */}
          <div className="md:col-span-3 rounded-2xl bg-zinc-900/70 border border-zinc-800 p-6 sm:p-7 shadow-2xl">
            <h2 className="text-base font-bold text-white mb-4">Send a Message</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">Your Name</label>
                <div className="relative">
                  <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="Alex Morgan"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">Purchase / Contact Email</label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="you@example.com"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">Topic</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-all"
                >
                  <option>Order / Download Issue</option>
                  <option>Billing &amp; Refund Inquiry</option>
                  <option>Product Question</option>
                  <option>General Inquiry</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">Message</label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  required
                  rows={5}
                  placeholder="Include your order reference or purchase email if asking about an order..."
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-all resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold py-3 transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20"
              >
                <Send size={16} />
                Open Support Email
              </button>
            </form>
          </div>

          {/* Business Details Card */}
          <div className="md:col-span-2 space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-6 space-y-5">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 mb-1">
                  Business Information
                </p>
                <h2 className="text-lg font-bold text-white">Velour Media LLC</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Single-seller Safe-for-Work (SFW) digital goods storefront.
                </p>
              </div>

              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <Mail size={16} className="text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-zinc-400">Support Email</p>
                    <a
                      href="mailto:support@velourmedia.site"
                      className="text-white font-medium hover:text-emerald-400 transition-colors"
                    >
                      support@velourmedia.site
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <MapPin size={16} className="text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-zinc-400">Registered Business Address</p>
                    <p className="text-zinc-200 text-xs leading-relaxed mt-0.5">
                      30 N Gould St, Ste N
                      <br />
                      Sheridan, WY 82801
                      <br />
                      United States
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock size={16} className="text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-zinc-400">Support Hours</p>
                    <p className="text-zinc-200 text-xs mt-0.5">
                      Monday – Friday, 9:00 AM – 6:00 PM EST
                    </p>
                    <p className="text-zinc-500 text-[11px] mt-0.5">
                      Typical response time: 24–48 business hours
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/50 border border-zinc-800 p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1.5">
                <ShieldCheck size={15} className="text-emerald-400" />
                Billing Statement Descriptor
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                All purchases on <span className="text-zinc-200">velourmedia.site</span> are one-time USD transactions processed securely via Stripe and appear on your card or bank statement as{' '}
                <span className="font-mono font-semibold text-white">VELOUR MEDIA</span>.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-900 py-6 px-4 text-xs text-zinc-500">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© 2026 Velour Media LLC. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            <button onClick={() => onNavigate('terms')} className="hover:text-zinc-300">
              Terms of Service
            </button>
            <button onClick={() => onNavigate('privacy')} className="hover:text-zinc-300">
              Privacy Policy
            </button>
            <button onClick={() => onNavigate('refund')} className="hover:text-zinc-300">
              Refund Policy
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
