import React, { useState } from "react";
import { generateDiagnosisPdf } from "../utils/jsonToPdf";
import DiagnosisReportPreview from "./DiagnosisReportPreview";
import { API_BASE } from "../config";

interface DiagnosisReportProps {
  sessionId: string;
  onNewDiagnosis: () => void;
}

const DiagnosisReport: React.FC<DiagnosisReportProps> = ({ sessionId, onNewDiagnosis }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const handleDownloadReport = async () => {
    setIsLoading(true);
    setError(null);
    setDownloadProgress(0);

    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
    }, 120000); // 120s timeout

    try {
      const url = `${API_BASE.replace(/\/$/, "")}/generate_report/${sessionId}`;
      const res = await fetch(url, { signal: controller.signal });

      // read content-type to decide how to handle response
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      console.log("Response status:", res.status, "content-type:", contentType);

      if (!res.ok) {
        // try to gather body for a better error message
        let msg = `Server responded with ${res.status}`;
        try {
          const txt = await res.text();
          if (txt) msg = txt;
        } catch (e) {
          /* ignore */
        }
        throw new Error(msg);
      }

      if (contentType.includes("application/pdf")) {
        // Backend returned PDF blob directly
        const blob = await res.blob();
        const downloadUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = downloadUrl;
        a.download = `diagnosis-report-${sessionId}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(downloadUrl);
        setIsDownloaded(true);
        setShowPreview(true);
      } else {
        // Assume JSON (text) — parse robustly
        const text = await res.text();
        console.log("Raw response body:", text);
        let data: any;
        try {
          data = JSON.parse(text);
        } catch (err) {
          console.error("Failed to parse JSON response:", err);
          throw new Error("Response is not valid JSON");
        }

        console.log("Diagnosis report JSON:", data);

        if (!data || !data.report) {
          throw new Error("Diagnosis report data is missing.");
        }
        const report = data.report;

        // Basic validations
        if (!report.PatientInfo || !report.PatientInfo.Age || !report.PatientInfo.Gender) {
          throw new Error("Report is missing patient information.");
        }
        if (!report.MainSymptoms || !Array.isArray(report.MainSymptoms)) {
          throw new Error("Report is missing main symptoms.");
        }
        if (!report.TopDiseaseMatches || !Array.isArray(report.TopDiseaseMatches)) {
          throw new Error("Report is missing disease matches.");
        }

        // generateDiagnosisPdf should return a jsPDF-like object with save()
        try {
          const doc = generateDiagnosisPdf(data);
          if (doc && typeof doc.save === "function") {
            doc.save(`diagnosis-report-${sessionId}.pdf`);
            setIsDownloaded(true);
            setShowPreview(true);
          } else {
            // fallback: stringify and download as text-based PDF or JSON
            console.warn("generateDiagnosisPdf returned unexpected value; downloading JSON as fallback.");
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(blob);
            link.download = `diagnosis-report-${sessionId}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
          }
        } catch (err) {
          console.error("Error generating PDF from JSON:", err);
          throw new Error("Failed to convert report to PDF on the client.");
        }
      }
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setError("Request timed out. Please try again.");
      } else {
        setError(err?.message || "Failed to download report");
      }
      console.error("handleDownloadReport error:", err);
    } finally {
      clearTimeout(timeout);
      setIsLoading(false);
      setDownloadProgress(0);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-lg overflow-hidden">
      {/* Header */}
      <div className="bg-green-600 p-6 text-center">
        <div className="w-20 h-20 bg-white rounded-full flex items-center justify-center mx-auto mb-4">
          <span className="material-icons text-green-600 text-4xl">check_circle</span>
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Diagnosis Complete</h2>
        <p className="text-green-100">
          Thank you for completing the diagnosis process. Your report is ready.
        </p>
      </div>

      {/* Body */}
      <div className="p-8">
        <div className="bg-green-50 rounded-lg p-6 mb-6">
          <div className="flex items-start">
            <span className="material-icons text-green-600 mr-3 text-xl">info</span>
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-1">Next Steps</h3>
              <p className="text-gray-700">
                We've analyzed your symptoms and created a detailed report. Please download
                and share it with your healthcare provider for a comprehensive evaluation.
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 p-4 rounded-md text-red-800 mb-6 flex items-start">
            <span className="material-icons text-red-600 mr-3">error_outline</span>
            <div>
              <p className="font-medium">Error downloading report</p>
              <p className="text-sm">{error}</p>
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div className="border border-gray-200 rounded-lg p-6">
            <div className="mb-6">
              <DiagnosisReportPreview sessionId={sessionId} />
            </div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center">
                <span className="material-icons text-gray-500 mr-3">description</span>
                <div>
                  <h4 className="font-medium text-gray-900">Diagnosis Report</h4>
                  <p className="text-sm text-gray-500">PDF Document</p>
                </div>
              </div>
              <div className="text-sm text-gray-500">
                {isDownloaded ? "Downloaded" : "Ready to download"}
              </div>
            </div>

            {downloadProgress > 0 && downloadProgress < 100 && (
              <div className="mb-4">
                <div className="flex justify-between text-sm text-gray-600 mb-1">
                  <span>Downloading...</span>
                  <span>{downloadProgress}%</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${downloadProgress}%` }}
                  ></div>
                </div>
              </div>
            )}

            <button
              onClick={handleDownloadReport}
              disabled={isLoading}
              className={`w-full py-3 px-4 rounded-lg font-semibold shadow transition-all flex items-center justify-center ${
                isLoading
                  ? "bg-gray-300 cursor-not-allowed text-gray-700"
                  : "bg-blue-600 hover:bg-blue-700 text-white transform hover:-translate-y-0.5"
              }`}
            >
              {isLoading ? (
                <>
                  <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white mr-2"></div>
                  Generating Report...
                </>
              ) : (
                <>
                  <span className="material-icons mr-2">download</span>
                  Download Diagnosis Report
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <button
              onClick={onNewDiagnosis}
              className="flex-1 py-3 px-4 rounded-lg font-medium text-blue-600 bg-white border border-blue-600 hover:bg-blue-50 transition-all flex items-center justify-center"
            >
              <span className="material-icons mr-2">add</span>
              Start New Diagnosis
            </button>

            <button
              onClick={() => {
                // Open email client with pre-filled subject
                const subject = "Medical Diagnosis Report";
                const body = "Please find attached my medical diagnosis report from MedTech.";
                window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
              }}
              className="flex-1 py-3 px-4 rounded-lg font-medium text-green-600 bg-white border border-green-600 hover:bg-green-50 transition-all flex items-center justify-center"
            >
              <span className="material-icons mr-2">email</span>
              Email Report to Doctor
            </button>
          </div>

          <div className="text-center mt-6">
            <p className="text-sm text-gray-600">
              Need help understanding your report?{" "}
              <a href="#" className="text-blue-600 hover:underline">
                Talk to a healthcare advisor
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DiagnosisReport;
