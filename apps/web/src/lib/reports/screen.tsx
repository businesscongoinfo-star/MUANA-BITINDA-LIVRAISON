import "server-only";
import { notFound } from "next/navigation";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { ReportSheet } from "@/components/report-sheet";
import { ApiError } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { reportPdf } from "./pdf";
import { csvResponse, pdfResponse } from "./respond";
import { reportTools, type Query } from "./tools";
import type { ReportDoc } from "./types";

type Load = (kind: string, query: Query) => Promise<ReportDoc | null>;

/** Page d'un document : le même code sert l'équipe et les boutiques. */
export const reportScreen = (base: string, load: Load, back: (kind: string, query: Query) => string) =>
  async function ReportScreen({
    params,
    searchParams,
  }: {
    params: Promise<{ type: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
  }) {
    const { type } = await params;
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
      const single = Array.isArray(value) ? value[0] : value;
      if (single) query.set(key, single);
    }
    let doc: ReportDoc | null = null;
    let problem: AdminApiProblem | null = null;
    try {
      doc = await load(type, query);
    } catch (cause) {
      // `redirect()` passe par une exception : elle n'est pas une panne.
      if (cause && typeof cause === "object" && "digest" in cause) throw cause;
      problem = await describeApiProblem(cause);
    }
    if (problem) return <ApiErrorPanel problem={problem} />;
    if (!doc) notFound();
    return <ReportSheet doc={doc} base={`${base}/${type}`} query={query} back={back(type, query)} />;
  };

/** Fichier du document : `/pdf` ou `/csv`. */
export const reportFile = (load: Load) =>
  async function GET(
    request: Request,
    { params }: { params: Promise<{ type: string; format: string }> },
  ): Promise<Response> {
    const { type, format } = await params;
    const { t, moment } = await reportTools();
    if (!(await readSession()).token) return new Response(t("expire"), { status: 401 });
    if (format !== "pdf" && format !== "csv") return new Response(t("introuvable"), { status: 404 });
    const query = new URL(request.url).searchParams;
    try {
      const doc = await load(type, query);
      if (!doc) return new Response(t("introuvable"), { status: 404 });
      if (format === "csv") return csvResponse(doc);
      const bytes = await reportPdf(doc, t("etabli", { date: moment(new Date().toISOString()) }));
      return pdfResponse(bytes, doc.file, query.has("voir"));
    } catch (cause) {
      const status = cause instanceof ApiError && [401, 403, 404].includes(cause.status) ? cause.status : 502;
      return new Response(t(status === 401 ? "expire" : "introuvable"), { status });
    }
  };
