import React, { useState } from 'react';
import { submitPatientData } from '../services/api';
import type { PatientData } from '../services/api';

interface PatientFormProps {
  onSubmitSuccess: (sessionId: string) => void;
  onError: (error: any) => void;
}

const PatientForm: React.FC<PatientFormProps> = ({ onSubmitSuccess, onError }) => {
  const [formData, setFormData] = useState<PatientData>({
    name: '',
    age: 0,
    gender: '',
    symptoms: ''
  });
  const [isLoading, setIsLoading] = useState(false);
  const [formTouched, setFormTouched] = useState({
    name: false,
    age: false,
    gender: false,
    symptoms: false
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    
    setFormData(prev => ({
      ...prev,
      [name]: name === 'age' ? parseInt(value) || 0 : value
    }));
    
    setFormTouched(prev => ({
      ...prev,
      [name]: true
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Mark all fields as touched for validation
    setFormTouched({
      name: true,
      age: true,
      gender: true,
      symptoms: true
    });

    // Check for validation errors
    if (!formData.name || !formData.age || !formData.gender || !formData.symptoms) {
      return;
    }
    
    try {
      setIsLoading(true);
      const response = await submitPatientData(formData);
  onSubmitSuccess(response.session_id);
  // Optionally show a temporary success state
  // (caller may navigate to next step after receiving session id)
    } catch (error) {
      onError(error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-gray-50 p-8 rounded-lg border border-gray-200 shadow-sm max-w-3xl mx-auto">
      <header className="mb-6 flex items-center justify-between">
        <h2 className="text-2xl font-semibold text-gray-800">Patient Information</h2>
        <div className="hidden sm:flex items-center text-sm text-gray-500">
          <span className="mr-3 font-medium text-gray-700">Step</span>
          <nav aria-label="Progress" className="flex items-center gap-3">
            <div className="flex items-center text-blue-600">
              <span className="material-icons text-base mr-1">person</span>
              <span className="text-sm font-medium">Patient Info</span>
            </div>
            <div className="text-gray-300">→</div>
            <div className="flex items-center text-gray-400">
              <span className="material-icons text-base mr-1">chat</span>
              <span className="text-sm">Chat</span>
            </div>
            <div className="text-gray-300">→</div>
            <div className="flex items-center text-gray-400">
              <span className="material-icons text-base mr-1">task_alt</span>
              <span className="text-sm">Results</span>
            </div>
          </nav>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="space-y-8" aria-labelledby="patient-form">
        <div className="bg-white p-5 rounded-md border border-gray-100 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-2">
                Full Name
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400" aria-hidden>
                  <span className="material-icons">person</span>
                </span>
                <input
                  type="text"
                  id="name"
                  name="name"
                  aria-label="Full name"
                  value={formData.name}
                  onChange={handleChange}
                  className={`w-full pl-10 pr-4 py-3 rounded-lg border focus:outline-none transition-colors text-gray-800 bg-gray-50 
                    ${formTouched.name && !formData.name ? 'border-red-500' : 'border-gray-200 focus:border-blue-600'} `}
                  placeholder="Jane Doe"
                />
              </div>
              {formTouched.name && !formData.name && (
                <p className="mt-1 text-sm text-red-600">Please enter your name</p>
              )}
            </div>

            <div>
              <label htmlFor="age" className="block text-sm font-medium text-gray-700 mb-2">
                Age
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400" aria-hidden>
                  <span className="material-icons">calendar_today</span>
                </span>
                <input
                  type="number"
                  id="age"
                  name="age"
                  min="0"
                  max="120"
                  aria-label="Age"
                  value={formData.age || ''}
                  onChange={handleChange}
                  className={`w-full pl-10 pr-4 py-3 rounded-lg border focus:outline-none transition-colors text-gray-800 bg-gray-50 
                    ${formTouched.age && !formData.age ? 'border-red-500' : 'border-gray-200 focus:border-blue-600'}`}
                  placeholder="e.g. 34"
                />
              </div>
              {formTouched.age && !formData.age && (
                <p className="mt-1 text-sm text-red-600">Please enter your age</p>
              )}
            </div>

            <div>
              <label htmlFor="gender" className="block text-sm font-medium text-gray-700 mb-2">
                Gender
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400" aria-hidden>
                  <span className="material-icons">wc</span>
                </span>
                <select
                  id="gender"
                  name="gender"
                  aria-label="Gender"
                  value={formData.gender}
                  onChange={handleChange}
                  className={`w-full pl-10 pr-10 py-3 rounded-lg border bg-gray-50 text-gray-800 focus:outline-none transition-colors appearance-none 
                    ${formTouched.gender && !formData.gender ? 'border-red-500' : 'border-gray-200 focus:border-blue-600'}`}
                >
                  <option value="">Select gender</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
                  <span className="material-icons">expand_more</span>
                </div>
              </div>
              {formTouched.gender && !formData.gender && (
                <p className="mt-1 text-sm text-red-600">Please select your gender</p>
              )}
            </div>

            <div className="md:col-span-2">
              <label htmlFor="symptoms" className="block text-sm font-medium text-gray-700 mb-2">
                Describe your symptoms
              </label>
              <div className="relative">
                <span className="absolute top-3 left-3 text-gray-400" aria-hidden>
                  <span className="material-icons">sick</span>
                </span>
                <textarea
                  id="symptoms"
                  name="symptoms"
                  rows={5}
                  aria-label="Symptoms description"
                  value={formData.symptoms}
                  onChange={handleChange}
                  className={`w-full pl-12 pr-4 py-3 rounded-lg border bg-gray-50 text-gray-800 focus:outline-none transition-colors 
                    ${formTouched.symptoms && !formData.symptoms ? 'border-red-500' : 'border-gray-200 focus:border-blue-600'}`}
                  placeholder="Briefly describe the symptoms, onset, severity, and any relevant context"
                />
              </div>
              {formTouched.symptoms && !formData.symptoms && (
                <p className="mt-1 text-sm text-red-600">Please describe your symptoms</p>
              )}
            </div>
          </div>
        </div>
        
        <div className="flex items-start gap-3">
          <input
            id="privacy-policy"
            name="privacy-policy"
            type="checkbox"
            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded mt-1"
            required
            aria-required
          />
          <label htmlFor="privacy-policy" className="text-sm text-gray-600">
            I agree to the <a href="#" className="font-semibold text-blue-600 hover:underline">privacy policy</a> and consent to sharing my health information.
          </label>
        </div>

        <div>
          <button
            type="submit"
            disabled={isLoading}
            className={`w-full py-4 px-4 rounded-lg font-semibold text-white shadow-md transition-transform focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-300 ${
              isLoading
              ? 'bg-green-400 cursor-not-allowed' 
              : 'bg-green-600 hover:bg-green-700 transform hover:-translate-y-0.5'
            }`}
            aria-live="polite"
          >
            {isLoading ? (
              <div className="flex items-center justify-center">
                <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white mr-3"></div>
                Submitting...
              </div>
              
            ) : (
              <div className="flex items-center justify-center">
                <span className="material-icons mr-2">send</span>
                Submit Symptoms
              </div>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

export default PatientForm;