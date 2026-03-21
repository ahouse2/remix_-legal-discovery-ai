import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  FileText, 
  Calendar, 
  Tag, 
  Database, 
  Download, 
  ZoomIn, 
  Maximize,
  Edit2,
  Eye,
  Save
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import AnnotationTools, { Annotation } from './AnnotationTools';

interface DocumentData {
  id: string;
  name: string;
  summary?: string;
  topics?: string[];
  webViewLink?: string;
  thumbnailLink?: string;
  contentUrl?: string;
  caseId?: string;
}

interface DocumentInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  docData: DocumentData | null;
  mode?: 'building' | 'presentation';
}

export default function DocumentInspector({ 
  isOpen, 
  onClose, 
  docData,
  mode = 'building'
}: DocumentInspectorProps) {
  const [activeTab, setActiveTab] = useState<'preview' | 'summary' | 'annotations'>('preview');
  const [zoom, setZoom] = useState(1);
  const [isEditing, setIsEditing] = useState(false);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const isReadOnly = mode === 'presentation';

  useEffect(() => {
    if (isOpen && docData) {
      loadAnnotations();
    }
  }, [isOpen, docData]);

  async function loadAnnotations() {
    if (!docData) return;
    
    try {
      setIsLoading(true);
      const response = await fetch(`/api/annotations?documentId=${docData.id}`);
      if (response.ok) {
        const data = await response.json();
        setAnnotations(data.annotations || []);
      }
    } catch (error) {
      console.error('Failed to load annotations:', error);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSaveAnnotations(newAnnotations: Annotation[]) {
    if (!docData) return;
    
    try {
      setAnnotations(newAnnotations);
      
      const response = await fetch('/api/annotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: docData.id,
          caseId: docData.caseId,
          annotations: newAnnotations
        })
      });

      if (response.ok) {
        console.log('Annotations saved successfully');
      }
    } catch (error) {
      console.error('Failed to save annotations:', error);
    }
  }

  function handleZoomIn() {
    setZoom(prev => Math.min(prev + 0.25, 4));
  }

  function handleZoomOut() {
    setZoom(prev => Math.max(prev - 0.25, 0.5));
  }

  function handleResetZoom() {
    setZoom(1);
  }

  function handleExportPDF() {
    alert('Export to PDF functionality would be implemented here');
  }

  if (!isOpen || !docData) return null;

  const isBuildingMode = mode === 'building';

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40"
          />
          
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed right-0 top-0 h-full w-full max-w-5xl bg-background border-l shadow-2xl z-50 flex flex-col"
          >
            {/* Header */}
            <div className="border-b p-4 bg-background">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <h2 className="text-xl font-bold truncate">{docData.name}</h2>
                  <p className="text-sm text-muted-foreground font-mono truncate">{docData.id}</p>
                </div>
                
                <div className="flex items-center gap-2">
                  {!isReadOnly && (
                    <>
                      <Button
                        variant={isBuildingMode ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setIsEditing(!isEditing)}
                        title={isBuildingMode ? 'Switch to Presentation Mode' : 'Switch to Building Mode'}
                      >
                        {isBuildingMode ? <Edit2 className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                      
                      {isEditing && (
                        <Button variant="default" size="sm" onClick={() => handleSaveAnnotations(annotations)}>
                          <Save className="w-4 h-4 mr-2" />
                          Save
                        </Button>
                      )}
                    </>
                  )}
                  
                  <Button variant="ghost" size="icon" onClick={onClose}>
                    <X className="w-6 h-6" />
                  </Button>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex items-center gap-2 mt-4">
                <Button
                  variant={activeTab === 'preview' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setActiveTab('preview')}
                >
                  Preview
                </Button>
                <Button
                  variant={activeTab === 'summary' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setActiveTab('summary')}
                >
                  Summary
                </Button>
                <Button
                  variant={activeTab === 'annotations' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setActiveTab('annotations')}
                >
                  Annotations ({annotations.length})
                </Button>
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-hidden">
              {activeTab === 'preview' && (
                <div className="h-full flex flex-col">
                  {/* Zoom Controls */}
                  <div className="border-b p-2 bg-muted/50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={handleZoomOut}>
                        <ZoomIn className="w-4 h-4 rotate-180" />
                      </Button>
                      <span className="text-sm font-mono w-16 text-center">
                        {Math.round(zoom * 100)}%
                      </span>
                      <Button variant="outline" size="sm" onClick={handleZoomIn}>
                        <ZoomIn className="w-4 h-4" />
                      </Button>
                      <Button variant="outline" size="sm" onClick={handleResetZoom}>
                        <Maximize className="w-4 h-4" />
                      </Button>
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={handleExportPDF}>
                        <Download className="w-4 h-4" />
                        Export PDF
                      </Button>
                    </div>
                  </div>

                  {/* Document Viewer */}
                  <div className="flex-1 overflow-auto bg-muted p-8">
                    {docData.contentUrl ? (
                      isEditing ? (
                        <AnnotationTools
                          imageUrl={docData.contentUrl}
                          onSaveAnnotations={handleSaveAnnotations}
                          initialAnnotations={annotations}
                          isReadOnly={!isBuildingMode}
                        />
                      ) : (
                        <div 
                          className="relative inline-block"
                          style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
                        >
                          <img
                            src={docData.contentUrl}
                            alt={docData.name}
                            className="max-w-none shadow-lg"
                            draggable={false}
                          />
                          
                          {/* Render existing annotations */}
                          {annotations.map(annotation => (
                            annotation.type === 'highlight' && (
                              <div
                                key={annotation.id}
                                className="absolute pointer-events-none"
                                style={{
                                  left: annotation.data.x,
                                  top: annotation.data.y,
                                  width: annotation.data.width,
                                  height: annotation.data.height,
                                  backgroundColor: annotation.color || 'rgba(254, 240, 138, 0.5)',
                                  border: '1px solid rgba(254, 240, 138, 0.8)'
                                }}
                              />
                            )
                          ))}
                        </div>
                      )
                    ) : docData.thumbnailLink ? (
                      <div 
                        className="relative inline-block"
                        style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
                      >
                        <img
                          src={docData.thumbnailLink}
                          alt={docData.name}
                          className="max-w-none shadow-lg"
                          referrerPolicy="no-referrer"
                          draggable={false}
                        />
                      </div>
                    ) : (
                      <div className="flex items-center justify-center h-full text-muted-foreground">
                        <FileText className="w-16 h-16 mr-4" />
                        <div>
                          <p className="font-semibold">No preview available</p>
                          <p className="text-sm">{docData.name}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'summary' && (
                <div className="h-full overflow-y-auto p-6 space-y-6">
                  <div className="bg-card rounded-xl p-6 border">
                    <div className="flex items-center gap-2 mb-4 text-primary">
                      <FileText className="w-5 h-5" />
                      <h3 className="font-semibold">Summary</h3>
                    </div>
                    <p className="text-muted-foreground leading-relaxed">
                      {docData.summary || "No summary available."}
                    </p>
                  </div>

                  {docData.topics && docData.topics.length > 0 && (
                    <div className="bg-card rounded-xl p-6 border">
                      <div className="flex items-center gap-2 mb-4 text-emerald-500">
                        <Tag className="w-5 h-5" />
                        <h3 className="font-semibold">Topics</h3>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {docData.topics.map((topic, i) => (
                          <span
                            key={i}
                            className="px-3 py-1 rounded-full bg-emerald-950/50 text-emerald-400 border border-emerald-900 text-sm"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="bg-card rounded-xl p-6 border">
                    <div className="flex items-center gap-2 mb-4 text-blue-500">
                      <Database className="w-5 h-5" />
                      <h3 className="font-semibold">Document Metadata</h3>
                    </div>
                    <dl className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-muted-foreground">Document ID:</dt>
                        <dd className="font-mono">{docData.id}</dd>
                      </div>
                      {docData.caseId && (
                        <div className="flex justify-between">
                          <dt className="text-muted-foreground">Case ID:</dt>
                          <dd className="font-mono">{docData.caseId}</dd>
                        </div>
                      )}
                      {docData.webViewLink && (
                        <div className="flex justify-between">
                          <dt className="text-muted-foreground">Web View:</dt>
                          <dd>
                            <a href={docData.webViewLink} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                              Open in browser
                            </a>
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>
              )}

              {activeTab === 'annotations' && (
                <div className="h-full overflow-y-auto p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold">Document Annotations</h3>
                    <span className="text-sm text-muted-foreground">
                      {annotations.length} annotation{annotations.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  {annotations.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground border border-dashed rounded-lg">
                      <Edit2 className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p>No annotations yet</p>
                      <p className="text-sm mt-2">
                        Switch to Preview tab and use the highlight or crop tools to add annotations
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {annotations.map(annotation => (
                        <div
                          key={annotation.id}
                          className="p-4 border rounded-lg bg-card"
                        >
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              {annotation.type === 'highlight' && (
                                <span className="w-4 h-4 rounded" style={{ backgroundColor: annotation.color || '#fef08a' }} />
                              )}
                              {annotation.type === 'crop' && <Crop className="w-4 h-4" />}
                              <span className="font-medium capitalize">{annotation.type}</span>
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {new Date(annotation.createdAt).toLocaleString()}
                            </span>
                          </div>
                          
                          {annotation.note && (
                            <p className="text-sm text-muted-foreground mt-2">
                              {annotation.note}
                            </p>
                          )}
                          
                          <div className="mt-2 text-xs font-mono text-muted-foreground">
                            Position: ({Math.round(annotation.data.x)}, {Math.round(annotation.data.y)})
                            {annotation.data.width && `, Size: ${Math.round(annotation.data.width)}×${Math.round(annotation.data.height)}`}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// Helper component for Crop icon
function Crop({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M18 22V8a2 2 0 0 0-2-2H2" />
    </svg>
  );
}
