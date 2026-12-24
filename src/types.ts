export type DegreeType = 'bachelors' | 'masters';

export type Housing = 'on_campus' | 'off_campus_with_family' | 'off_campus_not_with_family';

export type HousingChoice = 'default' | Housing;

export interface College {
  unit_id: string;
  name: string;
  short_name: string;
  alias?: string;
  city: string;
  state: string;
  sector: string;
  degrees: string[];
  default_housing: string;
}

export interface Profile {
  state: string;
  familyIncome: number;
  major: string;
  degreeType: DegreeType;
}

export interface WhatIf {
  parentContribution: number;
  monthlySaving: number;
  housing: HousingChoice;
}

export interface AppState {
  profile: Profile;
  whatIf: WhatIf;
  picks: College[];
}

export interface PlanPerson {
  college: string;
  major: string;
  degree_type: DegreeType;
  state: string;
  family_income: number;
  parent_contribution: number;
  student_employment_contribution: number;
  housing?: Housing;
}

export interface PlanFix {
  key?: string;
  title: string;
  body: string;
  amount?: string;
}

export interface PlanResult {
  total_borrowed: number;
  total_cost: number;
  federal_repayment_plan?: string;
  first_year_income?: number;
  minimum_feasible_budget?: number;
  success?: boolean;
  total_monthly_payments?: number[];
  [key: string]: unknown;
}

export interface PlanLoan {
  key?: string;
  name: string;
  borrowed: number;
}

export interface PlanHeadline {
  kind: string;
  total_borrowed?: number;
  monthly_payment?: number;
  income_share_pct?: number;
  fixed_monthly?: boolean;
  repayment_months?: number;
  college_years?: number;
  borrowed?:
    | number
    | {
        borrowed: number;
        borrowed_by_year?: number[];
        loans?: PlanLoan[];
      };
  breakdown?: {
    borrowed?: number;
    loans?: PlanLoan[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface PlanResponse {
  version?: string;
  engine?: string;
  person: {
    starting_income: number;
    parent_contribution?: number;
    student_employment_contribution?: number;
    tuition?: number;
    room_and_board?: number;
    other_expenses?: number;
    scholarships?: { name: string; amount: number; is_recurring?: boolean }[];
    graduation_time?: number;
    major?: string;
    [key: string]: unknown;
  };
  context?: Record<string, unknown>;
  defaults?: {
    college?: { id?: string | number; name?: string; state?: string; sector?: string };
    costs?: {
      tuition?: number;
      room_and_board?: number;
      other_expenses?: number;
      total?: number;
      housing?: string;
      default_housing?: string;
      years?: number;
    };
    aid?: { grants?: number; [key: string]: unknown };
    salary?: {
      amount?: number;
      major?: string;
      cip_code?: string;
      offering?: string;
      basis?: Record<string, unknown>;
    };
    notes?: string[];
  };
  payment_limit?: {
    guideline_share?: number;
    practical_share?: number;
    applied?: boolean;
    living_state?: string;
    living_metro?: string;
  };
  outcome: {
    kind: string;
    result?: PlanResult | null;
  };
  result?: PlanResult;
  lowest_fixed_payment?: {
    monthly_payment: number;
    share_of_salary?: number;
    result?: PlanResult;
  };
  headline?: PlanHeadline;
  explanation: {
    kind?: string;
    title: string;
    lead: string;
    details?: string[];
    fixes?: PlanFix[];
  };
  link?: { url?: string; note?: string; partner?: unknown };
  partner_note?: string;
  [key: string]: unknown;
}

export interface SnapshotMeta {
  captured_at: string;
  state: string;
  major: string;
  degree_type: DegreeType;
  family_income: number;
  parent_contributions: number[];
  student_employment_contribution: number;
  housing: 'default';
  college_ids: string[];
  note: string;
}

export interface SamplePlanEntry {
  college_id: string;
  family_income: number;
  parent_contribution: number;
  student_employment_contribution: number;
  response: PlanResponse;
}

export interface SnapshotFile {
  meta: SnapshotMeta;
  responses: SamplePlanEntry[];
}
