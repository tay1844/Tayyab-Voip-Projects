import React from 'react';
import { FileQuestion, ArrowLeft } from 'lucide-react';

interface NotFoundViewProps {
  attemptedRoute: string;
  onGoHome: () => void;
}

export const NotFoundView: React.FC<NotFoundViewProps> = ({ attemptedRoute, onGoHome }) => {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-lg mx-auto mt-8">
      <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-900 flex items-center justify-center mx-auto mb-4">
        <FileQuestion className="w-6 h-6" />
      </div>
      <h2 className="text-lg font-semibold text-slate-900">Page not found (404)</h2>
      <p className="text-sm text-slate-500 mt-1.5 mb-6">
        The section <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">{attemptedRoute}</code> does not exist in VoIPVault.
      </p>
      <button
        type="button"
        onClick={onGoHome}
        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Return to Dashboard
      </button>
    </div>
  );
};
