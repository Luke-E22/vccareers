/** The state the report Server Action returns to ReportPost (useActionState). */
export interface ReportState {
  status: "idle" | "done" | "error";
  message: string;
}

export const INITIAL_REPORT_STATE: ReportState = { status: "idle", message: "" };

/** The honeypot input's name. People never see it; a bot that fills it gets a quiet success. */
export const REPORT_HONEYPOT_FIELD = "company_website";

export type ReportAction = (previous: ReportState, formData: FormData) => Promise<ReportState>;
