import { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { 
  ZoomIn, 
  ZoomOut, 
  Maximize, 
  Highlighter, 
  Crop, 
  Type, 
  Trash2, 
  Save,
  RotateCcw,
  Download
} from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface Annotation {
  id: string;
  type: 'highlight' | 'crop' | 'note' | 'drawing';
  data: any;
  color?: string;
  note?: string;
  createdAt: string;
  createdBy: string;
}

interface AnnotationToolsProps {
  imageUrl: string;
  onSaveAnnotations: (annotations: Annotation[]) => Promise<void>;
  initialAnnotations?: Annotation[];
  isReadOnly?: boolean;
}

export default function AnnotationTools({
  imageUrl,
  onSaveAnnotations,
  initialAnnotations = [],
  isReadOnly = false
}: AnnotationToolsProps) {
  const [zoom, setZoom] = useState(1);
  const [activeTool, setActiveTool] = useState<'select' | 'highlight' | 'crop' | 'note'>('select');
  const [annotations, setAnnotations] = useState<Annotation[]>(initialAnnotations);
  const [isDrawing, setIsDrawing] = useState(false);
  const [cropMode, setCropMode] = useState(false);
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null);
  const [cropEnd, setCropEnd] = useState<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [highlights, setHighlights] = useState<Array<{ x: number; y: number; width: number; height: number }>>([]);
  const [currentHighlight, setCurrentHighlight] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const handleZoomIn = () => {
    setZoom(prev => Math.min(prev + 0.25, 4));
  };

  const handleZoomOut = () => {
    setZoom(prev => Math.max(prev - 0.25, 0.5));
  };

  const handleResetZoom = () => {
    setZoom(1);
  };

  const handleToolSelect = (tool: 'select' | 'highlight' | 'crop' | 'note') => {
    setActiveTool(tool);
    if (tool === 'crop') {
      setCropMode(true);
    } else {
      setCropMode(false);
      setCropStart(null);
      setCropEnd(null);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isReadOnly || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activeTool === 'highlight') {
      setIsDrawing(true);
      setCurrentHighlight({ x, y, width: 0, height: 0 });
    } else if (activeTool === 'crop') {
      setCropStart({ x, y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isReadOnly || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activeTool === 'highlight' && isDrawing && currentHighlight) {
      setCurrentHighlight({
        x: currentHighlight.x,
        y: currentHighlight.y,
        width: x - currentHighlight.x,
        height: y - currentHighlight.y
      });
    } else if (activeTool === 'crop' && cropStart) {
      setCropEnd({ x, y });
    }
  };

  const handleMouseUp = () => {
    if (isReadOnly) return;

    if (activeTool === 'highlight' && isDrawing && currentHighlight) {
      setIsDrawing(false);
      
      // Normalize negative widths
      const normalizedHighlight = {
        x: currentHighlight.width < 0 ? currentHighlight.x + currentHighlight.width : currentHighlight.x,
        y: currentHighlight.height < 0 ? currentHighlight.y + currentHighlight.height : currentHighlight.y,
        width: Math.abs(currentHighlight.width),
        height: Math.abs(currentHighlight.height)
      };

      if (normalizedHighlight.width > 10 && normalizedHighlight.height > 10) {
        const newAnnotation: Annotation = {
          id: `highlight-${Date.now()}`,
          type: 'highlight',
          data: normalizedHighlight,
          color: '#fef08a',
          createdAt: new Date().toISOString(),
          createdBy: 'user'
        };
        
        setAnnotations(prev => [...prev, newAnnotation]);
        setHighlights(prev => [...prev, normalizedHighlight]);
      }
      
      setCurrentHighlight(null);
    } else if (activeTool === 'crop' && cropStart && cropEnd) {
      setCropMode(false);
      
      const normalizedCrop = {
        x: Math.min(cropStart.x, cropEnd.x),
        y: Math.min(cropStart.y, cropEnd.y),
        width: Math.abs(cropEnd.x - cropStart.x),
        height: Math.abs(cropEnd.y - cropStart.y)
      };

      if (normalizedCrop.width > 20 && normalizedCrop.height > 20) {
        const newAnnotation: Annotation = {
          id: `crop-${Date.now()}`,
          type: 'crop',
          data: normalizedCrop,
          createdAt: new Date().toISOString(),
          createdBy: 'user'
        };
        
        setAnnotations(prev => [...prev, newAnnotation]);
      }
      
      setCropStart(null);
      setCropEnd(null);
    }
  };

  const handleDeleteAnnotation = (annotationId: string) => {
    setAnnotations(prev => prev.filter(a => a.id !== annotationId));
    if (activeTool === 'highlight') {
      setHighlights(prev => prev.filter((_, i) => annotations.find(a => a.id === annotationId)));
    }
  };

  const handleSaveAnnotations = async () => {
    await onSaveAnnotations(annotations);
  };

  const handleClearAll = () => {
    setAnnotations([]);
    setHighlights([]);
  };

  const handleExportImage = () => {
    // In a real implementation, this would export the image with annotations
    alert('Export functionality would download annotated image');
  };

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      {!isReadOnly && (
        <div className="border-b p-3 bg-background">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button
                variant={activeTool === 'select' ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleToolSelect('select')}
                title="Select"
              >
                <Type className="w-4 h-4" />
              </Button>
              
              <Button
                variant={activeTool === 'highlight' ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleToolSelect('highlight')}
                title="Highlight"
              >
                <Highlighter className="w-4 h-4" />
              </Button>
              
              <Button
                variant={activeTool === 'crop' ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleToolSelect('crop')}
                title="Crop"
              >
                <Crop className="w-4 h-4" />
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleZoomOut}>
                <ZoomOut className="w-4 h-4" />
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
              <Button
                variant="outline"
                size="sm"
                onClick={handleClearAll}
                disabled={annotations.length === 0}
                title="Clear all annotations"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
              
              <Button variant="outline" size="sm" onClick={handleExportImage}>
                <Download className="w-4 h-4" />
              </Button>
              
              <Button variant="default" size="sm" onClick={handleSaveAnnotations}>
                <Save className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Canvas */}
      <div className="flex-1 overflow-auto bg-zinc-100 dark:bg-zinc-900 p-8">
        <div
          ref={canvasRef}
          className="relative inline-block"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
            cursor: activeTool === 'highlight' ? 'crosshair' : activeTool === 'crop' ? 'cell' : 'default'
          }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          <img
            src={imageUrl}
            alt="Document"
            className="max-w-none"
            style={{ display: 'block' }}
            draggable={false}
          />

          {/* Render highlights */}
          {highlights.map((highlight, index) => (
            <div
              key={index}
              className="absolute pointer-events-none"
              style={{
                left: highlight.x,
                top: highlight.y,
                width: highlight.width,
                height: highlight.height,
                backgroundColor: 'rgba(254, 240, 138, 0.5)',
                border: '1px solid rgba(254, 240, 138, 0.8)'
              }}
            />
          ))}

          {/* Current highlight being drawn */}
          {currentHighlight && (
            <div
              className="absolute pointer-events-none"
              style={{
                left: currentHighlight.x,
                top: currentHighlight.y,
                width: currentHighlight.width,
                height: currentHighlight.height,
                backgroundColor: 'rgba(254, 240, 138, 0.5)',
                border: '2px dashed rgba(254, 240, 138, 0.8)'
              }}
            />
          )}

          {/* Render crop region */}
          {cropMode && cropStart && cropEnd && (
            <>
              <div
                className="absolute pointer-events-none border-2 border-dashed border-blue-500 bg-blue-500/10"
                style={{
                  left: Math.min(cropStart.x, cropEnd.x),
                  top: Math.min(cropStart.y, cropEnd.y),
                  width: Math.abs(cropEnd.x - cropStart.x),
                  height: Math.abs(cropEnd.y - cropStart.y)
                }}
              />
              <div className="absolute text-xs bg-blue-500 text-white px-2 py-1 rounded"
                style={{
                  left: Math.min(cropStart.x, cropEnd.x),
                  top: Math.min(cropStart.y, cropEnd.y) - 25
                }}
              >
                {Math.round(Math.abs(cropEnd.x - cropStart.x))} × {Math.round(Math.abs(cropEnd.y - cropStart.y))}
              </div>
            </>
          )}

          {/* Render saved annotations */}
          {annotations.map(annotation => (
            annotation.type === 'highlight' && (
              <div
                key={annotation.id}
                className="absolute group"
                style={{
                  left: annotation.data.x,
                  top: annotation.data.y,
                  width: annotation.data.width,
                  height: annotation.data.height,
                  backgroundColor: annotation.color || 'rgba(254, 240, 138, 0.5)',
                  border: '1px solid rgba(254, 240, 138, 0.8)'
                }}
              >
                {!isReadOnly && (
                  <button
                    onClick={() => handleDeleteAnnotation(annotation.id)}
                    className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            )
          ))}
        </div>
      </div>

      {/* Annotations Panel */}
      {!isReadOnly && annotations.length > 0 && (
        <div className="border-t p-4 bg-background">
          <h3 className="text-sm font-semibold mb-2">Annotations ({annotations.length})</h3>
          <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
            {annotations.map(annotation => (
              <motion.div
                key={annotation.id}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex items-center gap-2 px-3 py-1.5 bg-secondary rounded-md text-sm"
              >
                {annotation.type === 'highlight' && <Highlighter className="w-3 h-3" />}
                {annotation.type === 'crop' && <Crop className="w-3 h-3" />}
                <span>
                  {annotation.type} - {new Date(annotation.createdAt).toLocaleTimeString()}
                </span>
                <button
                  onClick={() => handleDeleteAnnotation(annotation.id)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
