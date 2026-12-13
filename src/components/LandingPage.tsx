import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Sparkles, BrainCircuit, Rocket, UsersRound, Target, BriefcaseBusiness, ArrowRight, ChevronDown, ChevronUp, ShieldCheck, Zap, Bot, BarChart3 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useHydrated } from '../lib/useHydrated';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenPrivacy: () => void;
}

const features = [
  { icon: UsersRound, title: 'Find Real People', desc: 'Discover contributors, founders and startup builders by skills, goals, experience and the work they actually want to do.' },
  { icon: Target, title: 'Match the Need', desc: 'Turn an open startup problem into a clear opportunity so the right people can understand the work before they connect.' },
  { icon: BrainCircuit, title: 'Use AI as Leverage', desc: 'Let MornAI keep company context, prepare conversations, organize decisions and help you move faster after the human connection.' },
  { icon: BriefcaseBusiness, title: 'Keep the Company Together', desc: 'Store startup memory, roadmaps, appointments, people and execution in one operating layer instead of another pile of tabs.' },
];

const steps = [
  ['01', 'Describe the problem', 'Tell MornAI what your startup needs, the role you need and what success looks like.'],
  ['02', 'Meet the right people', 'Browse real contributor profiles and opportunities, compare fit, save promising people and connect.'],
  ['03', 'Let AI handle the context', 'Keep the relationship, roadmap and company memory connected after the conversation starts.'],
];

const FAQItem = ({ question, answer }: { question: string; answer: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <motion.div className="mornai-glass-card overflow-hidden rounded-2xl shadow-sm transition-shadow hover:shadow-md">
      <button onClick={() => setIsOpen(!isOpen)} aria-expanded={isOpen} className="flex w-full items-center justify-between p-5 text-left">
        <span className="font-bold text-slate-900">{question}</span>
        {isOpen ? <ChevronUp className="h-5 w-5 text-indigo-600" /> : <ChevronDown className="h-5 w-5 text-slate-400" />}
      </button>
      {/* Answers stay in the server-rendered HTML so search engines and AI answer engines can read them. */}
      <motion.div
        initial={false}
        animate={{ height: isOpen ? 'auto' : 0, opacity: isOpen ? 1 : 0 }}
        transition={{ duration: 0.2, ease: 'easeInOut' }}
        className="overflow-hidden"
        aria-hidden={isOpen ? undefined : true}
      >
        <p className="px-5 pb-5 text-sm leading-6 text-slate-500">{answer}</p>
      </motion.div>
    </motion.div>
  );
};

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenAuth, onOpenPrivacy }) => {
  const [side, setSide] = useState<'owner' | 'freelancer'>('owner');
  // Entrance animations start only after hydration so the prerendered HTML is fully visible without JavaScript.
  const hydrated = useHydrated();

  const sideContent = {
    owner: {
      title: 'For startup owners',
      intro: 'Turn a real company need into a clear opportunity, then keep the work connected after the first conversation.',
      features: [
        ['Publish roles', 'Create focused opportunities with skills, responsibilities and startup context.'],
        ['Find contributors', 'Browse real people, compare evidence and start a founder conversation.'],
        ['Operate the work', 'Track tasks, roadmap, startup memory, appointments and team context.'],
      ],
      chat: '“I need a growth marketer who can own the launch loop.”',
      reply: 'MornAI turns that need into a structured opportunity and shows the people whose profiles match it.'
    },
    freelancer: {
      title: 'For contributors',
      intro: 'Show what you can actually do, discover real startup work and understand the company before you join.',
      features: [
        ['Build your profile', 'Make your skills, experience and goals searchable to founders.'],
        ['Discover opportunities', 'See startup roles with the work, skills and context in one place.'],
        ['Start the conversation', 'Send a focused appointment request instead of another generic application.'],
      ],
      chat: '“I want early-stage work where I can own a real outcome.”',
      reply: 'MornAI surfaces startup opportunities around your skills and lets your context travel with the introduction.'
    }
  } as const;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f8fafc] font-['Plus_Jakarta_Sans'] text-slate-900">
      <div className="mornai-ambient pointer-events-none fixed inset-0 -z-0" aria-hidden="true"><span className="mornai-orb mornai-orb-one" /><span className="mornai-orb mornai-orb-two" /><span className="mornai-orb mornai-orb-three" /></div>

      <header className="relative z-50 px-4 pt-4">
        <nav className="mx-auto flex max-w-6xl items-center justify-between mornai-glass-nav rounded-full px-5 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BrandLogo className="grid h-10 w-10 place-items-center overflow-hidden rounded-2xl bg-white shadow-md ring-1 ring-white/80" />
            <div>
              <b className="text-lg tracking-tight text-slate-950">MORN<span className="text-indigo-600">AI</span></b>
              <p className="hidden text-[9px] font-bold uppercase tracking-[.18em] text-slate-400 sm:block">Human startup network + AI operating layer</p>
            </div>
          </div>
          <div className="hidden items-center gap-7 text-xs font-semibold text-slate-500 md:flex">
            <a href="#features" className="transition-colors hover:text-slate-900">Platform</a>
            <a href="#how-it-works" className="transition-colors hover:text-slate-900">How it works</a>
            <a href="#faq" className="transition-colors hover:text-slate-900">FAQ</a>
          </div>
          <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: .98 }} onClick={() => onOpenAuth('login')} className="rounded-full bg-slate-950 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-indigo-700">Log in</motion.button>
        </nav>
      </header>

      <main className="relative z-10">
        <section className="px-5 pb-20 pt-20 text-center sm:px-8 sm:pt-24">
          <motion.div initial={hydrated ? { opacity: 0, y: 18 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: .24 }} className="mx-auto max-w-5xl">
            <span className="mornai-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-indigo-700"><UsersRound className="h-4 w-4" /> MornAI · Meet the people your startup actually needs</span>
            <motion.h1 initial={hydrated ? { opacity: 0, y: 25 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: .04, duration: .28 }} className="mt-7 text-5xl font-extrabold leading-[1.02] tracking-[-.04em] text-slate-950 sm:text-6xl md:text-7xl">
              Find the people.<br /><span className="text-indigo-600">Build the company.</span>
            </motion.h1>
            <motion.p initial={hydrated ? { opacity: 0, y: 18 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: .07 }} className="mx-auto mt-6 max-w-3xl text-base leading-7 text-slate-500 sm:text-lg">
              MornAI connects startup owners with real people who have the skills they need, then adds an AI operating layer that keeps the context, work and relationships moving.
            </motion.p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <motion.button whileHover={{ scale: 1.04, y: -2 }} whileTap={{ scale: .98 }} onClick={() => onOpenAuth('signup')} className="inline-flex items-center gap-2 rounded-full bg-slate-950 px-7 py-4 text-sm font-bold text-white shadow-xl shadow-slate-300/50 transition-colors hover:bg-indigo-700">
                Find your network <ArrowRight className="h-4 w-4" />
              </motion.button>
              <motion.button whileHover={{ y: -2 }} onClick={() => onOpenAuth('login')} className="mornai-glass-button rounded-full px-7 py-4 text-sm font-bold text-slate-700 hover:text-indigo-700">
                I already have an account
              </motion.button>
            </div>
          </motion.div>

          <motion.div initial={hydrated ? { opacity: 0, y: 35, scale: .97 } : false} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: .10, duration: .28 }} className="mx-auto mt-16 max-w-5xl mornai-glass-panel rounded-[30px] p-3">
            <div className="rounded-[24px] border border-slate-100 bg-slate-50 p-4 sm:p-7">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div className="flex gap-2"><span className="h-2.5 w-2.5 rounded-full bg-slate-300"/><span className="h-2.5 w-2.5 rounded-full bg-slate-300"/><span className="h-2.5 w-2.5 rounded-full bg-slate-300"/></div>
                <span className="text-[10px] font-bold uppercase tracking-[.2em] text-slate-400">Platform preview</span>
              </div>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                {[
                  { icon: BrainCircuit, label: 'AI Co-Founder', value: 'Startup context & decisions' },
                  { icon: Target, label: 'Roadmap', value: 'Milestones & next steps' },
                  { icon: UsersRound, label: 'Talent', value: 'People & open roles' },
                ].map((item, i) => { const Icon = item.icon; return <motion.div key={item.label} animate={{ y: [0, i % 2 ? -4 : 4, 0] }} transition={{ duration: 2.4 + i * .25, repeat: Infinity, ease: 'easeInOut' }} className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm"><span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon className="h-5 w-5"/></span><p className="mt-5 text-xs font-semibold text-slate-400">{item.label}</p><b className="mt-1 block text-base text-slate-900">{item.value}</b></motion.div>; })}
              </div>
            </div>
          </motion.div>
        </section>

        <section className="px-5 py-10 sm:px-8">
          <div className="mx-auto max-w-6xl overflow-hidden rounded-[32px] border border-white/80 bg-white/55 shadow-[0_28px_90px_rgba(79,70,229,.10)] backdrop-blur-2xl">
            <div className="grid lg:grid-cols-[.8fr_1.2fr]">
              <div className="border-b border-white/70 bg-gradient-to-br from-violet-50/85 via-white/75 to-sky-50/75 p-6 sm:p-8 lg:border-b-0 lg:border-r">
                <div className="flex items-center gap-2 rounded-2xl border border-white/80 bg-white/70 p-1 shadow-sm">
                  <button type="button" onClick={() => setSide('owner')} className={`flex-1 rounded-xl px-3 py-2.5 text-xs font-black transition ${side === 'owner' ? 'bg-slate-950 text-white shadow-lg' : 'text-slate-500 hover:bg-white'}`}>Owner</button>
                  <button type="button" onClick={() => setSide('freelancer')} className={`flex-1 rounded-xl px-3 py-2.5 text-xs font-black transition ${side === 'freelancer' ? 'bg-violet-600 text-white shadow-lg shadow-violet-200' : 'text-slate-500 hover:bg-white'}`}>Freelancer</button>
                </div>
                <span className="mt-8 inline-flex rounded-full bg-violet-100 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.16em] text-violet-700">Two-sided platform</span>
                <h2 className="mt-4 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">{sideContent[side].title}</h2>
                <p className="mt-4 text-sm leading-7 text-slate-500">{sideContent[side].intro}</p>
              </div>

              <div className="p-6 sm:p-8">
                <div className="grid gap-3 md:grid-cols-3">
                  {sideContent[side].features.map(([title, text]) => (
                    <div key={title} className="rounded-2xl border border-slate-200/80 bg-white/75 p-4 shadow-sm">
                      <p className="text-sm font-black text-slate-950">{title}</p>
                      <p className="mt-2 text-[11px] leading-5 text-slate-500">{text}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 rounded-[24px] border border-violet-100 bg-gradient-to-br from-violet-50/85 via-white/90 to-sky-50/85 p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-600 text-white shadow-lg shadow-violet-200"><Sparkles className="h-4 w-4" /></span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-[.14em] text-violet-600">MornAI conversation</p>
                      <p className="mt-2 text-sm font-bold leading-6 text-slate-800">{sideContent[side].chat}</p>
                      <div className="mt-3 rounded-2xl border border-white bg-white/80 p-3 text-[11px] leading-5 text-slate-500 shadow-sm">{sideContent[side].reply}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="px-5 py-20 sm:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[.22em] text-indigo-600">The MornAI loop</span>
              <h2 className="mt-4 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">People first. Context second. AI everywhere it helps.</h2>
              <p className="mt-4 leading-7 text-slate-500">Instead of treating networking as a directory and AI as a chatbot, MornAI connects the human relationship to the actual startup problem, then keeps the context useful after the introduction.</p>
            </div>
            <div className="mt-10 grid gap-5 md:grid-cols-2">
              {features.map((feature, i) => { const Icon = feature.icon; return <motion.div key={feature.title} initial={hydrated ? { opacity: 0, y: 25 } : false} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .2 }} transition={{ delay: i * .06 }} whileHover={{ y: -5 }} className="mornai-glass-card rounded-[26px] p-7 shadow-sm transition-shadow hover:shadow-xl"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><Icon className="h-6 w-6"/></span><h3 className="mt-6 text-xl font-extrabold text-slate-950">{feature.title}</h3><p className="mt-3 leading-7 text-slate-500">{feature.desc}</p></motion.div>; })}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="bg-white px-5 py-20 sm:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div><span className="text-xs font-bold uppercase tracking-[.22em] text-indigo-600">How it works</span><h2 className="mt-4 text-4xl font-extrabold tracking-tight text-slate-950">From startup need to real contribution.</h2></div>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-400"><ShieldCheck className="h-4 w-4 text-emerald-500"/> Human relationships, connected to company context</div>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {steps.map(([num, title, text], i) => <motion.div key={num} whileHover={{ y: -5 }} className="mornai-glass-card relative rounded-[26px] p-7"><span className="text-xs font-black tracking-[.2em] text-indigo-600">{num}</span><h3 className="mt-5 text-xl font-extrabold text-slate-950">{title}</h3><p className="mt-3 leading-7 text-slate-500">{text}</p>{i < steps.length - 1 && <span className="absolute right-[-18px] top-1/2 hidden h-px w-9 bg-slate-200 md:block"/>}</motion.div>)}
            </div>
          </div>
        </section>

        <section className="px-5 py-20 sm:px-8">
          <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-3">
            {[
              [UsersRound, 'Human-first', 'MornAI exists to help real startup owners and real contributors find each other.'],
              [Zap, 'AI-assisted', 'AI handles context, preparation and coordination so human work starts with less friction.'],
              [BarChart3, 'Compounding context', 'Every useful conversation, role and contribution can make the next recommendation more relevant.'],
            ].map(([Icon, title, text]) => <motion.div key={title as string} whileInView={{ opacity: [0, 1], y: [18, 0] }} viewport={{ once: true }} transition={{ duration: .24 }} className="mornai-glass-card rounded-2xl p-6 shadow-sm"><span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-950 text-white"><Icon className="h-5 w-5"/></span><b className="mt-5 block text-lg text-slate-950">{title as string}</b><p className="mt-2 text-sm leading-6 text-slate-500">{text as string}</p></motion.div>)}
          </div>
        </section>

        <section id="faq" className="bg-white px-5 py-20 sm:px-8">
          <div className="mx-auto max-w-3xl">
            <div className="text-center"><span className="text-xs font-bold uppercase tracking-[.22em] text-indigo-600">FAQ</span><h2 className="mt-4 text-4xl font-extrabold tracking-tight text-slate-950">Questions founders usually ask.</h2></div>
            <div className="mt-10 space-y-3">
              <FAQItem question="What is MornAI?" answer="MornAI is a startup network and AI workspace. Founders find real people for startup work, and an AI layer keeps company context, planning and execution connected." />
              <FAQItem question="Is MornAI mainly for AI teams?" answer="No. The core value of MornAI is the human network. AI is the leverage layer that helps founders prepare, organize and continue the work after people connect." />
              <FAQItem question="Who is MornAI for?" answer="MornAI is for startup founders who need co-founders, freelancers or specialists, and for contributors such as developers, designers, marketers and video editors who want early-stage startup work." />
              <FAQItem question="Can freelancers and contributors join MornAI?" answer="Yes. Contributors create a profile, add their skills and discover startups and roles that match the work they want to do. MornAI does not guarantee hiring, funding or business results." />
            </div>
          </div>
        </section>

        <section className="bg-white px-5 py-16 sm:px-8" aria-labelledby="learn-more">
          <div className="mx-auto max-w-6xl">
            <h2 id="learn-more" className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">Learn more about MornAI</h2>
            <p className="mt-3 max-w-2xl leading-7 text-slate-500">Guides for founders who need people, and for contributors who want startup work.</p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ['/for-startup-founders/', 'Find startup team members'],
                ['/find-startup-co-founder/', 'Find a startup co-founder'],
                ['/hire-startup-freelancers/', 'Hire startup freelancers'],
                ['/ai-startup-workspace/', 'AI workspace for founders'],
                ['/guides/build-your-startup-team/', 'Build your startup team'],
                ['/for-skilled-contributors/', 'Find startup work'],
                ['/guides/video-editors-startup-work/', 'Startup work for video editors'],
                ['/guides/', 'All startup guides'],
                ['/guides/hire-first-employee-startup/', 'Hiring your first employee'],
                ['/guides/co-founder-or-freelancer/', 'Co-founder or freelancer'],
                ['/guides/best-ai-workspace-for-startups/', 'Choosing an AI workspace'],
                ['/about/', 'About MornAI'],
              ].map(([href, label]) => (
                <a key={href} href={href} className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-bold text-slate-800 shadow-sm transition hover:border-indigo-200 hover:text-indigo-700">
                  {label}
                  <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:text-indigo-600" />
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="px-5 py-24 text-center sm:px-8">
          <motion.div initial={{ opacity: 0, scale: .97 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} className="mornai-glass-panel mx-auto max-w-4xl rounded-[34px] bg-white/[0.55] p-10 shadow-xl shadow-indigo-100/50 backdrop-blur-xl sm:p-14">
            <h2 className="text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">Your startup needs the right people, not another lonely dashboard.</h2>
            <p className="mx-auto mt-4 max-w-2xl leading-7 text-slate-500">Use MornAI to discover the right people, organize the work and keep the context that usually disappears between the first message and the next milestone.</p>
            <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: .98 }} onClick={() => onOpenAuth('signup')} className="mt-8 inline-flex items-center gap-2 rounded-full bg-slate-950 px-7 py-4 text-sm font-bold text-white hover:bg-indigo-700">Create your MornAI workspace <ArrowRight className="h-4 w-4"/></motion.button>
          </motion.div>
        </section>
      </main>

      <footer className="border-t border-white/70 bg-white/55 px-5 py-8 text-xs text-slate-500 backdrop-blur-xl sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
          <div><b className="text-slate-800">MORN<span className="text-indigo-600">AI</span></b><span className="ml-2">Human startup network + AI operating layer</span></div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href="/for-startup-founders/" className="font-semibold text-slate-500 transition-colors hover:text-indigo-600">For startup founders</a>
            <a href="/for-skilled-contributors/" className="font-semibold text-slate-500 transition-colors hover:text-indigo-600">For skilled contributors</a>
            <a href="/find-startup-co-founder/" className="font-semibold text-slate-500 transition-colors hover:text-indigo-600">Find a co-founder</a>
            <a href="/about/" className="font-semibold text-slate-500 transition-colors hover:text-indigo-600">About MornAI</a>
            <a href="/guides/build-your-startup-team/" className="font-semibold text-slate-500 transition-colors hover:text-indigo-600">Startup team guide</a>
            <a href="/guides/video-editors-startup-work/" className="font-semibold text-slate-500 transition-colors hover:text-indigo-600">Video editor guide</a>
            <button onClick={onOpenPrivacy} className="font-semibold text-slate-500 hover:text-indigo-600">Privacy Policy</button>
            <button onClick={() => onOpenAuth('login')} className="font-semibold text-slate-500 hover:text-indigo-600">Log in</button>
          </div>
        </div>
      </footer>
    </div>
  );
};
