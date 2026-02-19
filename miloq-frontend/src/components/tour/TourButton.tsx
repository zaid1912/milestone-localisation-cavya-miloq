import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import Joyride, { CallBackProps, EVENTS, STATUS, Step } from "react-joyride";
import { Button } from "@/components/ui/button";
import { Sparkles } from "lucide-react";

const projectsListSteps: Step[] = [
  {
    target: "#tour-projects-header",
    title: "Your Projects",
    content:
      "All your translation QA projects are listed here. Each project contains one or more XLIFF files ready for analysis.",
    placement: "bottom",
    disableBeacon: true,
  },
  {
    target: "#tour-new-project-btn",
    title: "Create a Project",
    content:
      "Start here to create a new project. You'll set the language pair, assign a client, and then upload your translation files.",
    placement: "bottom",
  },
  {
    target: "#tour-projects-table",
    title: "Open a Project",
    content:
      "Click any project name to open it. From there you can upload files, set QA instructions, and run AI analysis.",
    placement: "top",
  },
];

const newProjectSteps: Step[] = [
  {
    target: "#tour-project-id",
    title: "Project ID",
    content:
      "Enter a unique ID for this project — usually your client's reference number or a short descriptive name.",
    placement: "bottom",
    disableBeacon: true,
  },
  {
    target: "#tour-client-select",
    title: "Client",
    content:
      "Select an existing client or add a new one. Clients help you organise and filter your projects.",
    placement: "bottom",
  },
  {
    target: "#tour-create-project-btn",
    title: "Create the Project",
    content:
      "Once the details are filled in, click here. You'll be taken to the project page where you can upload files and start QA.",
    placement: "top",
  },
];

const INSTRUCTIONS_START_STEP = 2;

const projectDetailSteps: Step[] = [
  {
    target: "#tour-project-tabs",
    title: "Project Tabs",
    content:
      "Each project has 5 tabs. Let's walk through what each one does so you know exactly where to go.",
    placement: "bottom",
    disableBeacon: true,
  },
  {
    target: "#tour-tab-assets",
    title: "Project Information",
    content:
      "Start here. Upload your XLIFF file (and optional term list), then fill in Project Instructions to guide the AI.",
    placement: "bottom",
  },

  // ── Project Instructions (steps 2–7) — tour switches to assets tab ───
  {
    target: "#project-instructions-section",
    title: "Project Instructions",
    content:
      "These optional fields tell the AI how to evaluate your translation. The more detail you provide, the more accurate the results.",
    placement: "top",
  },
  {
    target: "#tone",
    title: "Tone",
    content: (
      <div>
        <p>Tell the AI what writing style to enforce.</p>
        <p className="mt-2 text-sm italic text-muted-foreground">
          Example: "Formal and professional. Avoid colloquialisms."
        </p>
      </div>
    ),
    placement: "top",
  },
  {
    target: "#gender-handling",
    title: "How to Handle Gender",
    content: (
      <div>
        <p>Guide how the AI flags gender-specific language.</p>
        <p className="mt-2 text-sm italic text-muted-foreground">
          Example: "Use gender-neutral language throughout."
        </p>
      </div>
    ),
    placement: "top",
  },
  {
    target: "#style-guide-highlights",
    title: "Style Guide Highlights",
    content: (
      <div>
        <p>
          Key rules from your client's style guide — the AI will flag
          violations.
        </p>
        <p className="mt-2 text-sm italic text-muted-foreground">
          Example: "Oxford comma. Numbers below 10 spelled out."
        </p>
      </div>
    ),
    placement: "top",
  },
  {
    target: "#audience",
    title: "Audience",
    content: (
      <div>
        <p>
          Who reads the final translation? Helps the AI assess register and
          clarity.
        </p>
        <p className="mt-2 text-sm italic text-muted-foreground">
          Example: "End customers, retail stores."
        </p>
      </div>
    ),
    placement: "top",
  },
  {
    target: ".save-instructions-btn",
    title: "Save Your Instructions",
    content:
      "Always save before running AI QA. These settings apply to every analysis in this project.",
    placement: "top",
  },

  {
    target: "#tour-tab-qa",
    title: "AI QA",
    content:
      "Once files are uploaded, run an AI-powered analysis to detect translation issues based on your instructions.",
    placement: "bottom",
  },
  {
    target: "#tour-tab-checks",
    title: "Traditional Checks",
    content:
      "Run rule-based checks for terminology consistency, formatting, punctuation, and other common errors.",
    placement: "bottom",
  },
  {
    target: "#tour-tab-consistency",
    title: "Consistency Between Files",
    content:
      "Check that the same source text is always translated the same way across all files in this project.",
    placement: "bottom",
  },
  {
    target: "#tour-tab-report",
    title: "Consolidated Report",
    content:
      "View a combined report of all QA analyses in one place — and download it to share with your team.",
    placement: "bottom",
  },
];

interface TourConfig {
  steps: Step[];
  key: string;
}

function getTourForRoute(pathname: string): TourConfig | null {
  if (pathname === "/projects")
    return { steps: projectsListSteps, key: "miloq-tour-projects-seen" };
  if (pathname === "/new-project")
    return { steps: newProjectSteps, key: "miloq-tour-new-project-seen" };
  if (/^\/projects\/.+/.test(pathname))
    return {
      steps: projectDetailSteps,
      key: "miloq-tour-project-detail-seen",
    };
  return null;
}

export function TourButton() {
  const location = useLocation();
  const [tourRun, setTourRun] = useState(false);

  const tour = getTourForRoute(location.pathname);

  useEffect(() => {
    setTourRun(false);
    if (!tour) return;
    if (localStorage.getItem(tour.key)) return;
    const timer = setTimeout(() => setTourRun(true), 1000);
    return () => clearTimeout(timer);
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCallback = (data: CallBackProps) => {
    const { status, type, index } = data;

    if (
      type === EVENTS.STEP_BEFORE &&
      index === INSTRUCTIONS_START_STEP &&
      /^\/projects\/.+/.test(location.pathname)
    ) {
      document.getElementById("tour-tab-assets")?.click();
    }

    if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
      if (tour) localStorage.setItem(tour.key, "true");
      // Also mark instructions tour seen so it doesn't auto-trigger separately
      localStorage.setItem("miloq-instructions-tour-seen", "true");
      setTourRun(false);
    }
  };

  if (!tour) return null;

  return (
    <>
      <Joyride
        steps={tour.steps}
        run={tourRun}
        continuous
        showProgress
        showSkipButton
        scrollToFirstStep
        callback={handleCallback}
        styles={{
          options: {
            primaryColor: "hsl(var(--primary))",
            zIndex: 10000,
          },
          tooltipTitle: {
            fontSize: "0.9rem",
            fontWeight: 600,
          },
          tooltipContent: {
            fontSize: "0.85rem",
            paddingTop: "0.5rem",
          },
        }}
        locale={{
          back: "Back",
          close: "Close",
          last: "Done",
          next: "Next",
          skip: "Skip tour",
        }}
      />
      <div className="fixed bottom-6 right-6 z-50">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setTourRun(true)}
          className="shadow-md gap-1.5 bg-background"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Quick Tour
        </Button>
      </div>
    </>
  );
}
