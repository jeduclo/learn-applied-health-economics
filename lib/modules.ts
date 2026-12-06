// Course structure: parts, modules and the title of every day.
// Adding notes for new days needs no change here: put the Markdown in content/notes/.

export type Module = {
  slug: string;
  number: number;
  title: string;
  short: string;
  part: number;
  color: string;
  firstDay: number;
  lastDay: number;
  summary: string;
  tools: string[];
  capstone: string;
  days: Record<number, string>;
};

export const PARTS: Record<number, string> = {
  1: "Health data and methods",
  2: "Causal evidence",
  3: "Economic evaluation and modelling",
  4: "HTA practice and delivery",
};

export const COURSE = {
  title: "Applied Health Economics, RWE & HTA",
  subtitle:
    "A 100-day course for the Quebec–Ontario corridor: from administrative health data to causal evidence, cost-effectiveness models and a bilingual HTA dossier.",
  totalDays: 100,
  // The GitHub repository students copy on the setup page (change to your own).
  repoUrl: "https://github.com/YOUR-GITHUB-NAME/corridor-health",
};

export const MODULES: Module[] = [
  {
    slug: "health-data",
    number: 1,
    title: "The Canadian Health System and Health Data Engineering",
    short: "Health system & data",
    part: 1,
    color: "#4f9cf9",
    firstDay: 1,
    lastDay: 10,
    summary:
      "Who pays for care in Ontario and Quebec, what records that leaves, the coding systems, and an analysis-ready cohort with costs in Python, R and SAS.",
    tools: ["Python", "DuckDB", "dbt", "R", "SAS"],
    capstone: "Analysis-ready cohort and 3-year cost dataset",
    days: {
      1: "Who Pays? Health Care and Drug Coverage in Ontario and Quebec",
      2: "Health Data in the Corridor: Who Holds What, and What It Can't See",
      3: "The Codes: Diagnoses, Interventions, Drugs, Fees and Case Mix",
      4: "Build the Warehouse with DuckDB and dbt",
      5: "Cohort Building I: Index Dates and Case Definitions",
      6: "Cohort Building II: Attrition, Data Dictionary and Small Cells",
      7: "Costing from Administrative Data",
      8: "R Day: The Cohort in R",
      9: "SAS Day: The Cohort in SAS",
      10: "Capstone: Cohort and Cost Dataset",
    },
  },
  {
    slug: "biostatistics",
    number: 2,
    title: "Biostatistics and Econometrics for Health Data",
    short: "Biostatistics & econometrics",
    part: 1,
    color: "#a78bfa",
    firstDay: 11,
    lastDay: 20,
    summary:
      "Skewed costs, counts, survival and extrapolation, competing risks, survey weights, utilities, multiple imputation and panel models on claims.",
    tools: ["Python", "statsmodels", "R", "survival", "flexsurv", "survey", "mice", "fixest"],
    capstone: "Burden-of-illness report by province",
    days: {
      11: "Skewed Costs: Log Models, Smearing and Gamma GLMs",
      12: "Zeros, Two-Part Models and Counts",
      13: "Survival I: Kaplan–Meier and Cox",
      14: "Survival II: Parametric Models and Extrapolation",
      15: "Competing Risks and Multi-State Models",
      16: "Survey Data and Bootstrap Weights",
      17: "Utilities: EQ-5D-5L and Mapping",
      18: "Missing Data and Multiple Imputation",
      19: "Panel Econometrics on Claims",
      20: "Capstone: Burden-of-Illness Report",
    },
  },
  {
    slug: "rwe",
    number: 3,
    title: "Causal Inference for Real-World Evidence",
    short: "Causal inference for RWE",
    part: 2,
    color: "#3ecf8e",
    firstDay: 21,
    lastDay: 30,
    summary:
      "DAGs, target trial emulation, time-related biases, propensity scores, doubly robust estimators, MSMs, subgroups and bias analysis for comparative effectiveness.",
    tools: ["Python", "scikit-learn", "R", "WeightIt", "cobalt", "MatchIt", "grf"],
    capstone: "Emulated trial of Renavex vs standard care",
    days: {
      21: "DAGs for Clinical Questions",
      22: "Target Trial Emulation",
      23: "Immortal Time and Other Time-Related Biases",
      24: "Propensity Scores, Weighting and Balance",
      25: "Doubly Robust Estimation: AIPW and TMLE",
      26: "Time-Varying Confounding and MSMs",
      27: "Heterogeneity and Subgroups",
      28: "Negative Controls, E-values and Bias Analysis",
      29: "RWE Standards and Reporting",
      30: "Capstone: An Emulated Trial of Renavex",
    },
  },
  {
    slug: "policy-evaluation",
    number: 4,
    title: "Health Policy Evaluation and Quasi-Experiments",
    short: "Policy evaluation",
    part: 2,
    color: "#22b8cf",
    firstDay: 31,
    lastDay: 40,
    summary:
      "Interrupted time series, difference-in-differences across provinces, synthetic control, regression discontinuity, IV, program evaluation and equity.",
    tools: ["Python", "statsmodels", "R", "fixest", "did", "Synth", "ivreg"],
    capstone: "Policy brief on a provincial reimbursement change",
    days: {
      31: "Interrupted Time Series",
      32: "Difference-in-Differences Across Provinces",
      33: "Staggered Adoption",
      34: "Synthetic Control",
      35: "Regression Discontinuity: Age-Based Coverage",
      36: "Instrumental Variables",
      37: "Program Evaluation Frameworks",
      38: "Equity and Distributional Effects",
      39: "Placebos, Falsification and Limitations",
      40: "Capstone: Policy Brief",
    },
  },
  {
    slug: "economic-evaluation",
    number: 5,
    title: "Economic Evaluation",
    short: "Economic evaluation",
    part: 3,
    color: "#f5a524",
    firstDay: 41,
    lastDay: 60,
    summary:
      "Concepts and the CDA-AMC and INESSS reference cases, costing, trial-based and regression-based CEA, CEA with RWE, budget impact and CHEERS.",
    tools: ["R", "BCEA", "Excel", "SAS"],
    capstone: "Trial-based CUA and 3-year budget impact for Renavex",
    days: {
      41: "Why Economic Evaluation: Types and Opportunity Cost",
      42: "Outcomes: QALYs, DALYs and Life-Years",
      43: "ICERs and the Cost-Effectiveness Plane",
      44: "Multiple Comparators and the Efficiency Frontier",
      45: "Net Benefit and Willingness-to-Pay in Canada",
      46: "Discounting and Time Horizon",
      47: "The CDA-AMC Reference Case I",
      48: "The CDA-AMC Reference Case II",
      49: "INESSS: What Differs",
      50: "Mini-Capstone: Auditing a Canadian CEA",
      51: "Costing I: Perspectives and Ontario Sources",
      52: "Costing II: Quebec, Drugs and Societal Costs",
      53: "Trial-Based CEA I: Patient-Level Data",
      54: "Trial-Based CEA II: Bootstrap and CEACs",
      55: "Regression-Based CEA",
      56: "CEA with Real-World Evidence",
      57: "Budget Impact I: Population and Uptake",
      58: "Budget Impact II: Template and Excel Build",
      59: "CHEERS 2022 and Critical Appraisal",
      60: "Capstone: CUA and Budget Impact",
    },
  },
  {
    slug: "decision-modelling",
    number: 6,
    title: "Decision-Analytic Modelling",
    short: "Decision modelling",
    part: 3,
    color: "#e5484d",
    firstDay: 61,
    lastDay: 80,
    summary:
      "Decision trees, Markov and partitioned survival models, calibration, sensitivity analysis, PSA, microsimulation, DES, value of information and validation.",
    tools: ["R", "dampack", "hesim", "voi", "simmer", "Excel"],
    capstone: "Full CUA in reference-case format, in R and Excel",
    days: {
      61: "Choosing a Model Structure",
      62: "Decision Trees I",
      63: "Decision Trees II: Screening and Tests",
      64: "Markov Models I: States and Traces",
      65: "Markov Models II: Rates, Probabilities and Corrections",
      66: "Markov Models III: Time Dependence and Tunnel States",
      67: "Calibration",
      68: "Partitioned Survival Models",
      69: "Partitioned Survival vs State Transition",
      70: "Mini-Capstone: Markov CUA in R and Excel",
      71: "Deterministic Sensitivity and Threshold Prices",
      72: "PSA I: Choosing Distributions",
      73: "PSA II: Correlation, CEACs and Convergence",
      74: "Microsimulation I",
      75: "Microsimulation II: Heterogeneity",
      76: "Discrete-Event Simulation",
      77: "Value of Information I: EVPI",
      78: "Value of Information II: EVPPI and EVSI",
      79: "Validation and Verification",
      80: "Capstone: Full CUA in Reference-Case Format",
    },
  },
  {
    slug: "evidence-synthesis",
    number: 7,
    title: "Evidence Synthesis and HTA Practice",
    short: "Evidence synthesis & HTA",
    part: 4,
    color: "#e93d82",
    firstDay: 81,
    lastDay: 90,
    summary:
      "Systematic reviews, risk of bias, meta-analysis, network meta-analysis, MAIC/STC, surrogates, reading CDA-AMC and INESSS reviews, pCPA and equity.",
    tools: ["R", "metafor", "netmeta", "multinma", "maic"],
    capstone: "Critique and reanalysis of the Renavex submission",
    days: {
      81: "Systematic Review Methods",
      82: "Risk of Bias",
      83: "Pairwise Meta-Analysis",
      84: "Network Meta-Analysis I",
      85: "Network Meta-Analysis II: Bayesian",
      86: "Population-Adjusted Indirect Comparisons",
      87: "Surrogate Endpoints",
      88: "Reading CDA-AMC and INESSS Reviews; pCPA",
      89: "Distributional CEA and Equity",
      90: "Capstone: Critique of a Submission",
    },
  },
  {
    slug: "delivery",
    number: 8,
    title: "Delivery, Communication and Career",
    short: "Delivery & career",
    part: 4,
    color: "#f76b15",
    firstDay: 91,
    lastDay: 100,
    summary:
      "Reproducible pipelines, tested models, Quarto reports, a Shiny app, communicating uncertainty, French, policy and consulting writing, portfolio and a mock HTA committee.",
    tools: ["R", "targets", "testthat", "Quarto", "Shiny"],
    capstone: "Mock HTA dossier defended before a committee",
    days: {
      91: "Reproducible Pipelines",
      92: "Testing Models",
      93: "Quarto Technical Reports",
      94: "A Shiny Model App",
      95: "Explaining Results and Uncertainty",
      96: "Journée en français",
      97: "Briefing Notes and Policy Memos",
      98: "Consulting Deliverables",
      99: "Portfolio and Mock Interview",
      100: "Final Capstone: Mock HTA Dossier",
    },
  },
];

export function moduleForDay(day: number): Module | undefined {
  return MODULES.find((m) => day >= m.firstDay && day <= m.lastDay);
}

export function getModule(slug: string): Module | undefined {
  return MODULES.find((m) => m.slug === slug);
}
