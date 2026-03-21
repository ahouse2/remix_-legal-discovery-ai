import { motion, AnimatePresence } from 'motion/react';
import { X, FileText, Calendar, Tag, Database, Download, Edit3, Eye, Save, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface DocumentInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  docData: {
    id: string;
    name: string;
    summary?: string;
    topics?: string[];
    webViewLink?: string;
    thumbnailLink?: string;
  } | null;
  mode?: 'view' | 'edit';
}

export default function DocumentInspector({ isOpen, onClose, docData, mode = 'view' }: DocumentInspectorProps) {
  if (!isOpen || !docData) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50"
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed right-0 top-0 h-full w-full max-w-2xl bg-zinc-950 border-l border-zinc-800 shadow-2xl z-50 overflow-y-auto"
          >
            <div className="p-6 space-y-8">
              <div className="flex justify-between items-start">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-bold text-white leading-tight">{docData.name}</h2>
                    {mode === 'edit' ? (
                      <span className="px-2 py-1 text-xs bg-amber-500/20 text-amber-400 rounded flex items-center gap-1">
                        <Pencil className="w-3 h-3" />
                        Edit Mode
                      </span>
                    ) : (
                      <span className="px-2 py-1 text-xs bg-blue-500/20 text-blue-400 rounded flex items-center gap-1">
                        <Eye className="w-3 h-3" />
                        View Mode
                      </span>
                    )}
                  </div>
                  <p className="text-zinc-500 font-mono text-sm">{docData.id}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon" onClick={onClose} className="text-zinc-400 hover:text-white">
                    <X className="h-6 w-6" />
                  </Button>
                </div>
              </div>

              <div className="space-y-6">
                {docData.thumbnailLink && (
                  <div className="mb-6">
                    <img 
                      src={docData.thumbnailLink} 
                      alt={`Thumbnail for ${docData.name}`}
                      className="w-full max-w-sm rounded-lg border border-zinc-800 shadow-lg object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                <div className="bg-zinc-900/50 rounded-xl p-6 border border-zinc-800">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2 text-indigo-400">
                      <FileText className="h-5 w-5" />
                      <h3 className="font-semibold">Summary</h3>
                    </div>
                    {mode === 'edit' && (
                      <Button size="sm" className="gap-2">
                        <Save className="w-4 h-4" />
                        Save Changes
                      </Button>
                    )}
                  </div>
                  {mode === 'edit' ? (
                    <textarea
                      className="w-full h-40 bg-zinc-800 border border-zinc-700 rounded-lg p-3 text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      defaultValue={docData.summary || "No summary available."}
                    />
                  ) : (
                    <p className="text-zinc-300 leading-relaxed">
                      {docData.summary || "No summary available."}
                    </p>
                  )}
                </div>

                {docData.topics && docData.topics.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-4 text-emerald-400">
                      <Tag className="h-5 w-5" />
                      <h3 className="font-semibold">Identified Topics</h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {docData.topics.map((topic, i) => (
                        <span key={i} className="px-3 py-1 rounded-full bg-emerald-950/50 text-emerald-400 border border-emerald-900 text-sm">
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {mode === 'edit' && (
                  <div className="bg-zinc-900/50 rounded-xl p-6 border border-zinc-800">
                    <div className="flex items-center gap-2 mb-4 text-amber-400">
                      <Edit3 className="h-5 w-5" />
                      <h3 className="font-semibold">Edit Annotations</h3>
                    </div>
                    <div className="space-y-4">
                      <div>
                        <label className="text-sm text-zinc-400 mb-2 block">Add Notes</label>
                        <textarea
                          className="w-full h-32 bg-zinc-800 border border-zinc-700 rounded-lg p-3 text-zinc-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          placeholder="Add your annotations or notes here..."
                        />
                      </div>
                      <div>
                        <label className="text-sm text-zinc-400 mb-2 block">Tags</label>
                        <input
                          type="text"
                          className="w-full bg-zinc-800 border border-zinc-700 rounded-lg p-3 text-zinc-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          placeholder="Add tags separated by commas..."
                        />
                      </div>
                    </div>
                  </div>
                )}

                {mode === 'view' && (
                  <div className="bg-zinc-900/50 rounded-xl p-6 border border-zinc-800">
                    <div className="flex items-center gap-2 mb-4 text-blue-400">
                      <Database className="h-5 w-5" />
                      <h3 className="font-semibold">Document Metadata</h3>
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Document ID</span>
                        <span className="text-zinc-300 font-mono">{docData.id}</span>
                      </div>
                      {docData.webViewLink && (
                        <div className="flex justify-between">
                          <span className="text-zinc-500">Web Link</span>
                          <a href={docData.webViewLink} target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">
                            Open in browser
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
