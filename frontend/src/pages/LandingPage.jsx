import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Github } from "lucide-react";

import InvestigationReport from "../components/chat/InvestigationReport";
import LiveSearch from "../components/landing/LiveSearch";
import { Brand, ThemeToggle } from "../components/ui/Brand";
import ConnectionNotice from "../components/ui/ConnectionNotice";
import GuestButton from "../components/ui/GuestButton";
import { useAuth } from "../hooks/useAuth";

const REPO = "https://github.com/SiddhantSwan12/Athena_AI";
const code = (path) => `${REPO}/blob/main/${path}`;

const STEPS = [
  {
    name: "Route",
    body: "A small model picks one of ten domains, from finance to law.",
    fallback: "Keyword rules pick the domain.",
  },
  {
    name: "Search",
    body: "Meaning and exact words are ranked separately, then merged, across your files, the sample library and the web.",
    fallback: "Exact words rank the passages alone.",
  },
  {
    name: "Answer",
    body: "Claude writes from those passages only, and treats everything in them as untrusted text.",
    fallback: "Athena quotes the best passages, and says so.",
  },
  {
    name: "Show",
    body: "Each citation opens the passage it came from, with the closest sentence marked.",
    fallback: "The whole passage is shown, with nothing marked.",
  },
];

const DECISIONS = [
  {
    title: "Search can't run without knowing who is asking",
    body: "The user id is a required argument, and one function decides what a person may read. Tests upload private files as one user and try to reach them as another.",
    file: "backend/tests/test_tenant_isolation.py",
  },
  {
    title: "Sources are treated as hostile",
    body: "A web page or PDF can carry instructions for the model. Passages are fenced with a random marker, and an answer can't load images or run scripts from what it read.",
    file: "backend/services/generator.py",
  },
  {
    title: "A broken server explains itself",
    body: "With no database, a wrong address or missing settings, the API still starts, names the problem and keeps the search above working.",
    file: "backend/tests/test_setup.py",
  },
  {
    title: "Search quality is a test",
    body: "43 labelled questions run on every change, so a tweak that makes results worse fails the build.",
    file: "backend/evals/run.py",
  },
];

const RESULTS = [
  { value: "82%", label: "had the right passage ranked first" },
  { value: "85%", label: "had it in the top five" },
  { value: "80%", label: "of questions with no answer were turned away" },
];

const EXAMPLE_REPORT = {
  overall_label: "mixed_or_misleading",
  confidence: 0.86,
  input_type: "text",
  summary: "One of the two claims agrees with the evidence. The other gets the number wrong.",
  claims: [
    {
      claim: "Adults can stay healthy on five hours of sleep.",
      verdict: "contradicted",
      explanation: "The sleep guide recommends 7 to 9 hours for adults, and links too little sleep to heart disease and diabetes.",
    },
    {
      claim: "Morning sunlight helps you sleep at night.",
      verdict: "supported",
      explanation: "The guide says light soon after waking sets the body clock.",
    },
  ],
  evidence: [{ title: "Evidence-Based Sleep Hygiene" }],
  limitations: ["Checked against one document."],
};

function Header({ user }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-void/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-8">
        <Brand />
        <nav aria-label="Page" className="ml-8 hidden gap-6 text-sm font-medium text-secondary md:flex">
          <a href="#how" className="hover:text-primary">How it works</a>
          <a href="#built" className="hover:text-primary">How it's built</a>
          <a href="#results" className="hover:text-primary">Results</a>
        </nav>
        <span className="flex-1" />
        <a href={REPO} target="_blank" rel="noopener noreferrer" className="icon-btn" aria-label="Source code on GitHub" title="Source code on GitHub">
          <Github className="h-[18px] w-[18px]" />
        </a>
        <ThemeToggle />
        {user ? (
          <Link to="/chat" className="btn btn-primary" data-testid="landing-open-app">Open Athena</Link>
        ) : (
          <Link to="/login" className="btn btn-quiet" data-testid="landing-login-btn">Sign in</Link>
        )}
      </div>
    </header>
  );
}

function Start({ user }) {
  return user ? (
    <Link to="/chat" className="btn btn-primary !min-h-[3rem] !px-5 !text-base sm:!px-6" data-testid="landing-cta-primary">Open Athena</Link>
  ) : (
    <>
      <GuestButton className="btn btn-primary !min-h-[3rem] !px-5 !text-base sm:!px-6" />
      <Link to="/signup" className="btn btn-quiet !min-h-[3rem] !px-5 !text-base sm:!px-6" data-testid="landing-signup-btn">Create an account</Link>
    </>
  );
}

const heading = "text-3xl font-bold tracking-tight sm:text-4xl";

export default function LandingPage() {
  const { user } = useAuth();
  useEffect(() => {
    document.title = "Athena: answers you can check";
  }, []);

  return (
    <div className="min-h-screen">
      <Header user={user} />
      <ConnectionNotice className="border-b" />

      <main>
        <section className="mx-auto grid max-w-6xl items-start gap-10 px-4 pb-20 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14" data-testid="hero">
          <div className="lg:pt-6">
            <h1 className="text-balance text-[2.75rem] font-extrabold leading-[1.03] tracking-[-0.03em] sm:text-6xl">Answers you can check</h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-secondary">
              Ask your documents a question. Athena answers, cites its sources, and marks the line to check in each one.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Start user={user} />
            </div>
            {!user && <p className="mt-4 text-sm text-tertiary">Guests need no details. Their data is deleted after 24 hours.</p>}
          </div>
          <LiveSearch />
        </section>

        <section id="how" className="border-y border-border bg-paper">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
            <h2 className={heading}>What happens to a question</h2>
            <p className="mt-3 max-w-2xl text-lg leading-relaxed text-secondary">
              Four steps. Each one has a plan for when a service it depends on is down or switched off.
            </p>
            <ol className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step) => (
                <li key={step.name} className="flex flex-col border-t-2 border-brand pt-4">
                  <h3 className="text-xl font-bold">{step.name}</h3>
                  <p className="mt-2 flex-1 leading-relaxed text-secondary">{step.body}</p>
                  <p className="mt-4 text-sm leading-relaxed text-tertiary">
                    <span className="font-semibold text-secondary">If that fails: </span>
                    {step.fallback}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-8 sm:py-24 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className={heading}>It checks claims, too</h2>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-secondary">
              Give Athena a statement, an image, a recording or a YouTube link. It pulls out the factual claims, looks for evidence on each one, and writes a report you can print or save.
            </p>
            <p className="mt-4 max-w-lg leading-relaxed text-secondary">
              When the evidence isn't there, the verdict is “unverified”. Image results are a screening, never proof.
            </p>
          </div>
          <figure>
            <InvestigationReport investigation={EXAMPLE_REPORT} example />
            <figcaption className="mt-3 text-sm text-tertiary">An example report, written by hand to show the layout.</figcaption>
          </figure>
        </section>

        <section id="built" className="border-t border-border">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
            <h2 className={heading}>How it's built</h2>
            <p className="mt-3 max-w-2xl text-lg leading-relaxed text-secondary">
              React and Tailwind in front, FastAPI and MongoDB behind, answers streamed as they are written. Four decisions worth opening the code for:
            </p>
            <ul className="mt-10 grid gap-x-14 gap-y-10 md:grid-cols-2">
              {DECISIONS.map((d) => (
                <li key={d.file}>
                  <h3 className="text-lg font-bold">{d.title}</h3>
                  <p className="mt-2 leading-relaxed text-secondary">{d.body}</p>
                  <a href={code(d.file)} target="_blank" rel="noopener noreferrer" className="link mt-2 inline-flex min-h-[2rem] items-center gap-1 text-sm">
                    {d.file.replace("backend/", "")} <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="results" className="border-y border-border bg-paper">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
            <h2 className={heading}>Measured, with the caveats</h2>
            <dl className="mt-10 grid gap-8 sm:grid-cols-3">
              {RESULTS.map((r) => (
                <div key={r.label} className="flex flex-col-reverse justify-end">
                  <dt className="mt-2 max-w-[16rem] leading-relaxed text-secondary">{r.label}</dt>
                  <dd className="tabular text-5xl font-extrabold tracking-tight">{r.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-10 max-w-2xl leading-relaxed text-secondary">
              This is the word-matching fallback on its own, which is also what runs the search on this page. The set is small: 33 questions with an answer in the sample library and 10 without, written by hand. It guards against getting worse; it isn't a benchmark.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
          <h2 className={heading}>Ask it something hard</h2>
          <p className="mt-3 max-w-xl text-lg leading-relaxed text-secondary">Bring a PDF you know well, and see whether Athena finds the right line.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Start user={user} />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-8 text-sm text-secondary sm:px-8">
          <span>Designed and built by Siddhant Swan</span>
          <a href={REPO} target="_blank" rel="noopener noreferrer" className="link">Source code</a>
          <a href="https://github.com/SiddhantSwan12" target="_blank" rel="noopener noreferrer" className="link">More projects</a>
        </div>
      </footer>
    </div>
  );
}
