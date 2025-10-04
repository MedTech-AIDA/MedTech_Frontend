// src/components/DiagnosisReportPreview.tsx
import React, { useEffect, useState } from "react";
import { API_BASE } from "../config";

/**
 * Minimal TypeScript types reflecting the report JSON we expect.
 * Keep these conservative — widen as the backend schema evolves.
 */
type PatientInfo = {
  Age?: string | number;
  Gender?: string;
  [k: string]: any;
};

type DiseaseInner = Record<string, any>;
type DiseaseMatch = Record<string, DiseaseInner>;

type Report = {
  PatientInfo?: PatientInfo;
  Urgency?: string;
  Recommendation?: string;
  ReasonForConsultation?: string;
  MainSymptoms?: string[];
  TopDiseaseMatches?: DiseaseMatch[];
  [k: string]: any;
};

interface DiagnosisReportPreviewProps {
  sessionId: string;
}

const safeJson = async (response: Response) => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (err) {
    // Provide a helpful error if backend returned non-JSON content
    throw new Error("Backend did not return valid JSON.");
  }
};

const DiagnosisReportPreview: React.FC<DiagnosisReportPreviewProps> = ({ sessionId }) => {
  const [report, setReport] = useState<Report | null>(null);
  const [patientName, setPatientName] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setError("Invalid session id.");
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    const fetchReport = async () => {
      setLoading(true);
      setError(null);

      try {
        const base = API_BASE.replace(/\/$/, "");
        const res = await fetch(`${base}/generate_report/${encodeURIComponent(sessionId)}`, { signal });

        if (!res.ok) {
          // Try to read body for more info if available
          const body = await res.text();
          throw new Error(body || `Failed to fetch report: ${res.status} ${res.statusText}`);
        }

        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        if (!contentType.includes("application/json")) {
          // Backend returned something else (PDF, HTML, etc.)
          throw new Error("Unexpected content type received from server. Expected JSON report.");
        }

        const data = await safeJson(res);
        // Expecting { report: {...}, patient_details?: {...} }
        if (!data || typeof data !== "object" || !data.report) {
          throw new Error("Report payload is missing or malformed.");
        }

        // basic runtime validation
        const r: Report = data.report;
        setReport(r);

        // patient_details may be top-level or inside report; be defensive
        const name =
          (data.patient_details && data.patient_details.name) ||
          (r.PatientInfo && (r.PatientInfo as any).name) ||
          null;
        setPatientName(name);
      } catch (err: any) {
        if (err?.name === "AbortError") {
          setError("Report request was canceled.");
        } else {
          setError(err?.message || "Failed to load report preview.");
        }
        setReport(null);
        setPatientName(null);
      } finally {
        setLoading(false);
      }
    };

    fetchReport();

    // cleanup on unmount / session change
    return () => {
      controller.abort();
    };
  }, [sessionId]);

  if (loading) return <div className="text-center py-8">Loading report preview...</div>;
  if (error) return <div className="text-center text-red-600 py-8">{error}</div>;
  if (!report) return <div className="text-center text-gray-500 py-8">No report data available.</div>;

  const renderDiseaseMatch = (dMatch: DiseaseMatch, idx: number) => {
    // Each diseaseMatch is expected to look like { "Disease1": { Name1: "...", MatchLevel1: "...", ... } }
    const diseaseKey = Object.keys(dMatch)[0];
    const inner = dMatch[diseaseKey];
    // extract numeric suffix if present (helps access Name1, MatchLevel1, etc.)
    const suffixMatch = diseaseKey.match(/(\d+)$/);
    const num = suffixMatch ? suffixMatch[1] : "";
    const getField = (base: string) => (num ? inner[`${base}${num}`] : inner[base]);

    const name = getField("Name") || inner.name || diseaseKey;
    const matchLevel = getField("MatchLevel") || inner.matchLevel || "";

    const renderArray = (fieldName: string) => {
      const arr = getField(fieldName) || inner[fieldName] || inner[fieldName.toLowerCase()];
      if (!Array.isArray(arr)) return null;
      return (
        <ul className="list-disc ml-6">
          {arr.map((it: any, i: number) => (
            <li key={`${fieldName}-${i}`}>{String(it)}</li>
          ))}
        </ul>
      );
    };

    return (
      <li key={`${diseaseKey}-${idx}`} className="mb-2">
        <div className="font-semibold">
          {String(name)} {matchLevel ? <span className="text-xs text-gray-600">({String(matchLevel)})</span> : null}
        </div>

        {renderArray("PreHospitalCare")}
        {renderArray("SymptomsToWatch")}
        {renderArray("SelfCare")}
        {renderArray("MedicationSuggestion")}
      </li>
    );
  };

  return (
    <div className="bg-green-50 border border-green-300 rounded-lg p-6 mb-6">
      <h3 className="text-xl font-bold mb-2 text-green-800">Diagnosis Report Summary</h3>

      {patientName && (
        <div className="mb-2">
          <span className="font-semibold">Patient Name:</span> {patientName}
        </div>
      )}

      <div className="mb-4">
        <span className="font-semibold">Patient Info:</span>{" "}
        Age: {String(report.PatientInfo?.Age ?? "N/A")}, Gender: {String(report.PatientInfo?.Gender ?? "N/A")}
      </div>

      <div className="mb-2">
        <span className="font-semibold">Urgency:</span> {String(report.Urgency ?? "N/A")}
      </div>

      <div className="mb-2">
        <span className="font-semibold">Recommendation:</span> {String(report.Recommendation ?? "N/A")}
      </div>

      <div className="mb-2">
        <span className="font-semibold">Reason for Consultation:</span> {String(report.ReasonForConsultation ?? "N/A")}
      </div>

      <div className="mb-4">
        <span className="font-semibold">Main Symptoms:</span>
        <ul className="list-disc ml-6">
          {(report.MainSymptoms && report.MainSymptoms.length > 0 ? report.MainSymptoms : ["N/A"]).map((s, idx) => (
            <li key={`sym-${idx}`}>{String(s)}</li>
          ))}
        </ul>
      </div>

      <div>
        <span className="font-semibold">Top Disease Matches:</span>
        <ol className="list-decimal ml-6">
          {(report.TopDiseaseMatches && report.TopDiseaseMatches.length > 0 ? report.TopDiseaseMatches : []).map(
            (dm, i) => renderDiseaseMatch(dm as DiseaseMatch, i)
          )}
        </ol>
      </div>
    </div>
  );
};

export default DiagnosisReportPreview;
