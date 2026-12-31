import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Bot,
  Cloud,
  Code2,
  PackageCheck,
  RadioTower,
  Sparkles,
  Activity,
  Clock3,
  Layers3,
  ChevronRight,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { conversationsQueryOptions, profileQueryOptions } from "@/lib/karacter-queries";

type ServiceId = "cloudsim" | "evilsmm" | "digitalcourier" | "dependa-go";

const upcomingServices: Array<{
  id: ServiceId;
  name: string;
  eyebrow: string;
  description: string;
  topics: string[];
  icon: typeof Cloud;
  tone: string;
  logoUrl?: string;
  placeholderLogo?: string;
  websiteUrl?: string;
}> = [
  {
    id: "cloudsim",
    name: "CloudSim",
    eyebrow: "Cloud telecom",
    description: "Manage eSIMs, virtual numbers, SMS, voice calls and telecom usage from one workspace.",
    topics: ["eSIM management", "Virtual numbers", "SMS and voice", "Usage and billing"],
    icon: RadioTower,
    tone: "violet",
    placeholderLogo: "/services/cloudsim.svg",
  },
  {
    id: "evilsmm",
    name: "EvilSMM Panel",
    eyebrow: "Social commerce",
    description: "A social-networking service marketplace for discovering, buying and selling digital promotion services.",
    topics: ["Service marketplace", "Orders and fulfilment", "Seller tools", "Earnings and awareness"],
    icon: Layers3,
    tone: "rose",
    placeholderLogo: "/services/evilsmm.svg",
  },
  {
    id: "digitalcourier",
    name: "DigitalCourier",
    eyebrow: "Delivery and tracking",
    description: "Create delivery requests, follow shipment progress and receive clear order updates.",
    topics: ["Delivery requests", "Shipment tracking", "Order updates", "Delivery history"],
    icon: PackageCheck,
    tone: "amber",
    placeholderLogo: "/services/digitalcourier.svg",
  },
  {
    id: "dependa-go",
    name: "Dependa Go",
    eyebrow: "Developer tooling",
    description: "Automate repository, dependency, package and configuration management workflows.",
    topics: ["Repository checks", "Dependency updates", "Package management", "Configuration health"],
    icon: Code2,
    tone: "blue",
    placeholderLogo: "/services/dependa-go.svg",
  },
];

const slides = [
  {
    label: "ONE HUB, MORE POSSIBILITIES",
    title: "Your services, in one place.",
    copy: "Move between AI, communications, commerce, delivery and developer tools from a single workspace.",
  },
  {
    label: "BUILT TO EXPAND",
    title: "A workspace that grows with you.",
    copy: "New services can be added without changing how you access your Karacter Hub account.",
  },
  {
    label: "YOUR WORKSPACE",
    title: "Start with what is available.",
    copy: "Karacter Chat is ready now. More connected services will appear here as they become available.",
  },
];

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard | Karacter Hub" },
      { name: "description", content: "Your Karacter Hub services and activity." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { userId, displayName } = Route.useRouteContext();
  const firstName = displayName.trim().split(/\\s+/)[0] || "there";
  const { data: conversations = [], isLoading } = useQuery({
    ...conversationsQueryOptions(userId),
    retry: 1,
  });
  const { data: profile } = useQuery({ ...profileQueryOptions(userId), retry: 1 });
  const username = profile?.display_name.trim() || firstName;
  const lastActivity = conversations.length
    ? new Date(Math.max(...conversations.map((conversation) => Date.parse(conversation.updated_at)))).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : "No activity yet";
  const [activeSlide, setActiveSlide] = useState(0);
  const [selectedService, setSelectedService] = useState<ServiceId | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  const selected = upcomingServices.find((service) => service.id === selectedService);
  const activeSlideContent = slides[activeSlide] ?? slides[0]!;

  return (
    <main className="hub-dashboard">
      <header className="hub-dashboard__header">
        <Link to="/dashboard" className="hub-dashboard__brand" aria-label="Karacter Hub dashboard">
          <img src="/logo.png" alt="" />
          <span>Karacter Hub</span>
        </Link>
        <nav className="hub-dashboard__actions" aria-label="Workspace">
          <Link to="/integrations">Integrations</Link>
          <Link to="/settings">Settings</Link>
          <Button asChild size="sm">
            <Link to="/chat">Open Karacter <ArrowUpRight aria-hidden="true" /></Link>
          </Button>
        </nav>
      </header>

      <section className="hub-dashboard__welcome">
        <div>
          <p className="hub-dashboard__eyebrow"><Sparkles aria-hidden="true" /> YOUR WORKSPACE</p>
          <h1>Welcome back, {username}.</h1>
          <p>Choose a service to continue, or explore what is coming to Karacter Hub.</p>
        </div>
        <div className="hub-dashboard__welcome-mark" aria-hidden="true"><Bot /></div>
      </section>

      <section className="hub-dashboard__activity" aria-label="Your activity">
        <div className="hub-dashboard__activity-heading">
          <div><Activity aria-hidden="true" /><h2>Your activity</h2></div>
          <span>ACCOUNT OVERVIEW</span>
        </div>
        <div className="hub-dashboard__metrics">
          <article><span className="hub-dashboard__metric-icon"><Bot /></span><div><strong>{isLoading ? "—" : conversations.length}</strong><span>Conversations</span></div></article>
          <article><span className="hub-dashboard__metric-icon"><Clock3 /></span><div><strong>{isLoading ? "—" : lastActivity}</strong><span>Last conversation</span></div></article>
          <article><span className="hub-dashboard__metric-icon"><Layers3 /></span><div><strong>5</strong><span>Available and upcoming</span></div></article>
        </div>
      </section>

      <section className="hub-dashboard__services" aria-labelledby="hub-services-title">
        <div className="hub-dashboard__section-heading">
          <div><p className="hub-dashboard__eyebrow">EXPLORE KARACTER HUB</p><h2 id="hub-services-title">Your services</h2></div>
          <span>More services will be added over time</span>
        </div>
        <div className="hub-service-grid">
          <article className="hub-service-card hub-service-card--karacter">
            <div className="hub-service-card__top">
              <span className="hub-service-card__icon"><img src="/services/karacter.svg" alt="" /></span>
              <span className="hub-service-status hub-service-status--available">Available</span>
            </div>
            <p className="hub-service-card__eyebrow">AI ASSISTANT</p>
            <h3>Karacter</h3>
            <p className="hub-service-card__description">Think, research, learn and create with your personal Karacter AI assistant.</p>
            <div className="hub-service-card__topics"><Link to="/chat">Conversations</Link><Link to="/chat">Voice</Link><Link to="/chat">Multilingual</Link></div>
            <Button asChild className="hub-service-card__button"><Link to="/chat">Open Karacter Chat <ArrowUpRight aria-hidden="true" /></Link></Button>
          </article>

          {upcomingServices.map((service) => {
            const Icon = service.icon;
            return (
              <article className={`hub-service-card hub-service-card--${service.tone}`} key={service.id}>
                <div className="hub-service-card__top">
                  <span className="hub-service-card__icon"><img src={service.logoUrl ?? (service.websiteUrl ? `https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(service.websiteUrl)}&sz=128` : service.placeholderLogo ?? `/services/${service.id}.svg`)} alt="" onError={(event) => { event.currentTarget.hidden = true; const fallback = event.currentTarget.nextElementSibling; if (fallback instanceof SVGElement) fallback.style.display = "block"; }} /><Icon className="hub-service-card__fallback-icon" aria-hidden="true" /></span>
                  <span className="hub-service-status">Coming soon</span>
                </div>
                <p className="hub-service-card__eyebrow">{service.eyebrow.toUpperCase()}</p>
                <h3>{service.name}</h3>
                <p className="hub-service-card__description">{service.description}</p>
                <div className="hub-service-card__topics">{service.topics.slice(0, 3).map((topic) => <button key={topic} type="button" onClick={() => setSelectedService(service.id)}>{topic}</button>)}</div>
                <Button type="button" variant="outline" className="hub-service-card__button" onClick={() => setSelectedService(service.id)}>
                  Explore service <ChevronRight aria-hidden="true" />
                </Button>
              </article>
            );
          })}
          <article className="hub-service-card hub-service-card--more">
            <div className="hub-service-card__top"><span className="hub-service-card__icon"><Sparkles aria-hidden="true" /></span><span className="hub-service-status">Expanding</span></div>
            <p className="hub-service-card__eyebrow">MORE TO COME</p>
            <h3>More services</h3>
            <p className="hub-service-card__description">This space is reserved for future Karacter Hub services and integrations.</p>
            <div className="hub-service-card__topics"><button type="button" onClick={() => setSelectedService(null)}>New tools</button><button type="button" onClick={() => setSelectedService(null)}>New workflows</button></div>
            <Button type="button" variant="outline" className="hub-service-card__button" onClick={() => setSelectedService(null)}>Explore as they launch <ChevronRight aria-hidden="true" /></Button>
          </article>
        </div>
      </section>

      {selected && (
        <section className="hub-service-preview" aria-live="polite" aria-labelledby="hub-service-preview-title">
          <div><p className="hub-dashboard__eyebrow">SERVICE PREVIEW · COMING SOON</p><h2 id="hub-service-preview-title">{selected.name}</h2><p>{selected.description}</p></div>
          <ul>{selected.topics.map((topic) => <li key={topic}>{topic}</li>)}</ul>
          <Button type="button" variant="ghost" onClick={() => setSelectedService(null)}>Close preview</Button>
        </section>
      )}

      <section className="hub-dashboard__slideshow" aria-label="Karacter Hub highlights">
        <div className="hub-dashboard__slide-copy" key={activeSlide}>
          <p className="hub-dashboard__eyebrow">{activeSlideContent.label}</p>
          <h2>{activeSlideContent.title}</h2>
          <p>{activeSlideContent.copy}</p>
        </div>
        <div className="hub-dashboard__slide-controls" aria-label="Choose highlight">
          {slides.map((slide, index) => (
            <button key={slide.label} type="button" aria-label={`Show highlight ${index + 1}`} aria-pressed={activeSlide === index} onClick={() => setActiveSlide(index)} />
          ))}
        </div>
        <span className="hub-dashboard__slide-art" aria-hidden="true"><Cloud /><Sparkles /><Bot /></span>
      </section>

      <footer className="hub-dashboard__footer">
        <span>Karacter Hub · Your services, connected.</span>
        <Link to="/chat">Continue to Karacter <ArrowUpRight aria-hidden="true" /></Link>
      </footer>
    </main>
  );
}
