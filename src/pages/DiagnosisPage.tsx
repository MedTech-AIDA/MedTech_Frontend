import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import PatientForm from '../components/PatientForm';
import DiagnosisTest from '../components/DiagnosisTest';
import DiagnosisReport from '../components/DiagnosisReport';
import { storeSessionId } from '../utils/sessionStorage';

enum DiagnosisStep {
  PATIENT_INFO,
  FOLLOW_UP,
  REPORT
}

const DiagnosisPage: React.FC = () => {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState<DiagnosisStep>(DiagnosisStep.PATIENT_INFO);
  const [sessionId, setSessionId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [transition, setTransition] = useState(false);
  const [isConnected, setIsConnected] = useState(false);

  const handlePatientSubmit = useCallback((newSessionId: string) => {
    setSessionId(newSessionId);
    storeSessionId(newSessionId);
    setCurrentStep(DiagnosisStep.FOLLOW_UP);
  }, []);

  const handleFollowUpComplete = useCallback(() => {
    setTransition(true);
    setIsConnected(false);

    // Add a small delay for the transition effect
    setTimeout(() => {
      setCurrentStep(DiagnosisStep.REPORT);
      setTransition(false);
    }, 300);
  }, []);

  const handleStartNewDiagnosis = useCallback(() => {
    setTransition(true);
    setIsConnected(false);

    // Add a small delay for the transition effect
    setTimeout(() => {
      setSessionId('');
      setError(null);
      setCurrentStep(DiagnosisStep.PATIENT_INFO);
      setTransition(false);
    }, 300);
  }, []);

  const handleViewReasoning = useCallback(() => {
    if (sessionId) {
      navigate(`/reasoning/${sessionId}`);
    }
  }, [sessionId, navigate]);

  const handleError = useCallback((err: any) => {
    console.error('Error in diagnosis process:', err);
    setError(err.message || 'An error occurred. Please try again.');
    setIsConnected(false);
  }, []);

  const handleConnectionStatus = useCallback((status: boolean) => {
    setIsConnected(status);
  }, []);

  const getStepName = (step: DiagnosisStep): string => {
    switch (step) {
      case DiagnosisStep.PATIENT_INFO:
        return 'Patient Information';
      case DiagnosisStep.FOLLOW_UP:
        return 'Diagnosis Chat';
      case DiagnosisStep.REPORT:
        return 'Diagnosis Report';
      default:
        return 'Unknown Step';
    }
  };

  return (
    <div className="pb-10 sm:pb-12 lg:pb-16 relative overflow-hidden">
      <div className="mx-auto px-4 md:px-8 text-gray-800 pt-24 lg:pt-28 max-w-5xl">
        <header className="text-center mb-12">
          <h1 className="text-3xl md:text-4xl font-semibold text-gray-900 mb-3">Advanced Diagnosis System</h1>
          <p className="text-gray-600 max-w-2xl mx-auto">
            Get a comprehensive analysis of your symptoms through our AI-powered medical diagnosis system
          </p>
        </header>

        {error && (
          <div className="bg-red-50 p-4 rounded-md text-red-800 mb-6 flex items-start">
            <span className="material-icons text-red-600 mr-3">error_outline</span>
            <div>
              <p className="font-medium">Error</p>
              <p>{error}</p>
              <button
                className="mt-2 text-red-600 underline"
                onClick={handleStartNewDiagnosis}
              >
                Start Over
              </button>
            </div>
          </div>
        )}

        {/* Step indicator */}
        <div className="mb-12">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg md:text-xl font-medium text-gray-900">{getStepName(currentStep)}</h2>
            <div className="text-sm text-gray-500">Step {currentStep + 1} of 3</div>
          </div>

          <div className="flex items-center">
            <div
              className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center border ${
                currentStep >= DiagnosisStep.PATIENT_INFO
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-600 border-gray-300'
                }`}
            >
              <span className="material-icons text-base">person</span>
            </div>

            <div className={`h-0.5 flex-1 ${currentStep > DiagnosisStep.PATIENT_INFO ? 'bg-blue-600' : 'bg-gray-200'}`}></div>

            <div
              className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center border ${
                currentStep >= DiagnosisStep.FOLLOW_UP
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-600 border-gray-300'
                }`}
            >
              <span className="material-icons text-base">chat</span>
            </div>

            <div className={`h-0.5 flex-1 ${currentStep > DiagnosisStep.FOLLOW_UP ? 'bg-blue-600' : 'bg-gray-200'}`}></div>

            <div
              className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center border ${
                currentStep >= DiagnosisStep.REPORT
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-600 border-gray-300'
                }`}
            >
              <span className="material-icons text-base">summarize</span>
            </div>
          </div>

          <div className="flex justify-between text-xs text-gray-600 mt-3">
            <div className={currentStep === DiagnosisStep.PATIENT_INFO ? 'text-blue-600 font-medium' : ''}>Patient Info</div>
            <div className={currentStep === DiagnosisStep.FOLLOW_UP ? 'text-blue-600 font-medium' : ''}>Chat</div>
            <div className={currentStep === DiagnosisStep.REPORT ? 'text-blue-600 font-medium' : ''}>Results</div>
          </div>
        </div>

        {/* Current step content with transitions */}
        <div
          className={`transition-opacity duration-300 ${
            transition ? 'opacity-0 transform -translate-y-4' : 'opacity-100'
            }`}
        >
          {currentStep === DiagnosisStep.PATIENT_INFO && (
            <PatientForm
              onSubmitSuccess={handlePatientSubmit}
              onError={handleError}
            />
          )}

          {currentStep === DiagnosisStep.FOLLOW_UP && sessionId && (
            <DiagnosisTest onComplete={handleFollowUpComplete} />
          )}

          {currentStep === DiagnosisStep.REPORT && sessionId && (
            <div>
              <DiagnosisReport
                sessionId={sessionId}
                onNewDiagnosis={handleStartNewDiagnosis}
              />
              <div className="mt-8 text-center">
                <button
                  onClick={handleViewReasoning}
                  className="inline-flex items-center px-6 py-3 border border-blue-700 text-base font-medium rounded-md text-blue-700 bg-white hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                >
                  <span className="material-icons mr-2">lightbulb</span>
                  View Diagnostic Reasoning
                </button>
                <p className="text-sm text-gray-500 mt-3">
                  See how our AI arrived at this diagnosis based on your symptoms and answers
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DiagnosisPage;