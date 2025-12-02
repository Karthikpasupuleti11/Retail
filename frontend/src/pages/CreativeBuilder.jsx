import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api } from "@/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import {
  Layers, ArrowLeft, Upload, Wand2, Download, AlertTriangle,
  CheckCircle, XCircle, Eye, EyeOff, Lock, Unlock, Trash2,
  Plus, Minus, RotateCcw, Type, Image as ImageIcon, Palette,
  Square, Smartphone, Monitor, Move, ZoomIn, ZoomOut, Loader2
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const FORMAT_OPTIONS = [
  { value: "1:1", label: "Square", width: 1080, height: 1080, icon: Square },
  { value: "9:16", label: "Stories", width: 1080, height: 1920, icon: Smartphone },
  { value: "4:5", label: "Portrait", width: 1080, height: 1350, icon: Smartphone },
  { value: "1.9:1", label: "Landscape", width: 1200, height: 628, icon: Monitor },
];

const SAFE_ZONES = {
  "9:16": { top: 200, bottom: 250 },
  "4:5": { top: 150, bottom: 200 },
  "1:1": { top: 50, bottom: 50 },
  "1.9:1": { top: 30, bottom: 30 },
};

const DEFAULT_COLORS = [
  "#1a1a2e", "#16213e", "#0f3460", "#e94560",
  "#533483", "#2c3e50", "#27ae60", "#f39c12",
];

export default function CreativeBuilder() {
  const { projectId, creativeId } = useParams();
  const navigate = useNavigate();
  
  // State
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [project, setProject] = useState(null);
  const [creative, setCreative] = useState(null);
  const [assets, setAssets] = useState([]);
  const [colorPalettes, setColorPalettes] = useState([]);
  
  // Input state
  const [inputs, setInputs] = useState({
    headline: "",
    sub_headline: "",
    price: "",
    promotion_end_date: "",
    brand_colors: [...DEFAULT_COLORS.slice(0, 3)],
    format_type: "1:1",
    packshot_ids: [],
    logo_id: null,
    background_id: null,
    background_color: "#1a1a2e",
  });
  
  // Editor state
  const [selectedLayoutIndex, setSelectedLayoutIndex] = useState(0);
  const [selectedElementId, setSelectedElementId] = useState(null);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [zoom, setZoom] = useState(0.5);
  const [uploading, setUploading] = useState(false);
  
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  // Load data
  useEffect(() => {
    loadData();
  }, [projectId, creativeId]);

  const loadData = async () => {
    try {
      const [projectRes, assetsRes, palettesRes] = await Promise.all([
        api.get(`/projects/${projectId}`),
        api.get("/assets"),
        api.get("/colors/palettes"),
      ]);
      
      setProject(projectRes.data);
      setAssets(assetsRes.data);
      setColorPalettes(palettesRes.data);

      if (creativeId) {
        const creativeRes = await api.get(`/creatives/${creativeId}`);
        setCreative(creativeRes.data);
        setInputs(creativeRes.data.input_data);
        setSelectedLayoutIndex(creativeRes.data.selected_layout_index || 0);
      }
    } catch (err) {
      toast.error("Failed to load data");
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  };

  // File upload
  const handleFileUpload = async (e, assetType) => {
    const files = e.target.files;
    if (!files?.length) return;

    setUploading(true);
    
    for (const file of files) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("asset_type", assetType);

        const response = await api.post("/assets/upload", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        setAssets((prev) => [response.data, ...prev]);
        toast.success(`${assetType} uploaded!`);

        // Auto-select if it's the first of its type
        if (assetType === "packshot" && inputs.packshot_ids.length < 3) {
          setInputs((prev) => ({
            ...prev,
            packshot_ids: [...prev.packshot_ids, response.data.id],
          }));
        } else if (assetType === "logo" && !inputs.logo_id) {
          setInputs((prev) => ({ ...prev, logo_id: response.data.id }));
        } else if (assetType === "background" && !inputs.background_id) {
          setInputs((prev) => ({ ...prev, background_id: response.data.id }));
        }
      } catch (err) {
        toast.error(`Failed to upload ${file.name}`);
      }
    }
    
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Background removal
  const handleRemoveBackground = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    toast.info("Removing background...");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await api.post("/assets/remove-background", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setAssets((prev) => [response.data, ...prev]);
      setInputs((prev) => ({
        ...prev,
        packshot_ids: [...prev.packshot_ids, response.data.id].slice(0, 3),
      }));
      toast.success("Background removed!");
    } catch (err) {
      toast.error("Failed to remove background");
    } finally {
      setUploading(false);
    }
  };

  // Generate layouts
  const handleGenerate = async () => {
    if (!inputs.headline && inputs.packshot_ids.length === 0) {
      toast.error("Please add at least a headline or packshot");
      return;
    }

    setGenerating(true);
    toast.info("AI is generating layouts...");

    try {
      const response = await api.post("/creatives/generate", {
        ...inputs,
        project_id: projectId,
      });

      setCreative(response.data);
      setSelectedLayoutIndex(0);
      toast.success("Layouts generated!");

      // Navigate to the creative URL if new
      if (!creativeId) {
        navigate(`/builder/${projectId}/${response.data.id}`, { replace: true });
      }
    } catch (err) {
      toast.error("Failed to generate layouts");
    } finally {
      setGenerating(false);
    }
  };

  // Update element in layout
  const updateElement = (elementId, updates) => {
    if (!creative) return;

    const updatedLayouts = [...creative.layouts];
    const layout = updatedLayouts[selectedLayoutIndex];
    const elementIndex = layout.elements.findIndex((e) => e.id === elementId);
    
    if (elementIndex >= 0) {
      layout.elements[elementIndex] = {
        ...layout.elements[elementIndex],
        ...updates,
      };
      setCreative({ ...creative, layouts: updatedLayouts });
    }
  };

  // Delete asset
  const handleDeleteAsset = async (assetId) => {
    try {
      await api.delete(`/assets/${assetId}`);
      setAssets((prev) => prev.filter((a) => a.id !== assetId));
      
      // Remove from inputs
      setInputs((prev) => ({
        ...prev,
        packshot_ids: prev.packshot_ids.filter((id) => id !== assetId),
        logo_id: prev.logo_id === assetId ? null : prev.logo_id,
        background_id: prev.background_id === assetId ? null : prev.background_id,
      }));
      
      toast.success("Asset deleted");
    } catch (err) {
      toast.error("Failed to delete asset");
    }
  };

  // Export
  const handleExport = async (format = "png") => {
    if (!creative) return;

    const layout = creative.layouts[selectedLayoutIndex];
    
    if (!layout.is_valid) {
      toast.error("Cannot export: Please fix validation errors first");
      return;
    }

    setExporting(true);

    try {
      // For now, we'll use canvas-based export
      const canvas = document.createElement("canvas");
      canvas.width = layout.canvas_width;
      canvas.height = layout.canvas_height;
      const ctx = canvas.getContext("2d");

      // Fill background
      ctx.fillStyle = layout.background_color || "#1a1a2e";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Sort elements by z-index
      const sortedElements = [...layout.elements].sort((a, b) => a.z_index - b.z_index);

      // Draw elements (simplified)
      for (const elem of sortedElements) {
        if (elem.type === "headline" || elem.type === "subheadline" || elem.type === "price") {
          ctx.fillStyle = elem.color || "#ffffff";
          ctx.font = `${elem.font_weight || "700"} ${elem.font_size || 48}px ${elem.font_family || "Inter"}`;
          ctx.fillText(elem.content || "", elem.x, elem.y + (elem.font_size || 48));
        } else if (elem.type === "valuetile") {
          ctx.fillStyle = elem.background_color || "#e94560";
          ctx.fillRect(elem.x, elem.y, elem.width, elem.height);
        }
      }

      // Convert to blob
      canvas.toBlob(
        (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `creative_${creative.id}.${format}`;
          a.click();
          URL.revokeObjectURL(url);
          toast.success("Creative exported!");
        },
        format === "jpg" ? "image/jpeg" : "image/png",
        0.9
      );
    } catch (err) {
      toast.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  // Get current layout
  const currentLayout = creative?.layouts?.[selectedLayoutIndex];
  const formatConfig = FORMAT_OPTIONS.find((f) => f.value === inputs.format_type);
  const safeZone = SAFE_ZONES[inputs.format_type] || { top: 50, bottom: 50 };

  // Render canvas element
  const renderElement = (element) => {
    const isSelected = selectedElementId === element.id;
    const asset = assets.find((a) => 
      (element.type === "packshot" && inputs.packshot_ids.includes(a.id)) ||
      (element.type === "logo" && inputs.logo_id === a.id)
    );

    const style = {
      position: "absolute",
      left: `${element.x * zoom}px`,
      top: `${element.y * zoom}px`,
      width: `${element.width * zoom}px`,
      height: `${element.height * zoom}px`,
      zIndex: element.z_index,
      transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
      cursor: element.locked ? "not-allowed" : "move",
      outline: isSelected ? "2px solid #3b82f6" : undefined,
      boxShadow: isSelected ? "0 0 20px rgba(59, 130, 246, 0.3)" : undefined,
    };

    if (element.type === "headline" || element.type === "subheadline" || element.type === "price") {
      return (
        <div
          key={element.id}
          style={{
            ...style,
            color: element.color || "#ffffff",
            fontSize: `${(element.font_size || 48) * zoom}px`,
            fontFamily: element.font_family || "Space Grotesk",
            fontWeight: element.font_weight || "700",
            display: "flex",
            alignItems: "center",
          }}
          onClick={() => !element.locked && setSelectedElementId(element.id)}
          data-testid={`canvas-element-${element.id}`}
        >
          {element.content || (element.type === "headline" ? "Headline" : element.type === "price" ? "$XX.XX" : "Sub-headline")}
          {element.locked && <Lock className="w-3 h-3 ml-1 opacity-50" />}
        </div>
      );
    }

    if (element.type === "valuetile") {
      return (
        <div
          key={element.id}
          style={{
            ...style,
            backgroundColor: element.background_color || "#e94560",
            borderRadius: `${8 * zoom}px`,
          }}
          onClick={() => !element.locked && setSelectedElementId(element.id)}
          data-testid={`canvas-element-${element.id}`}
        >
          {element.locked && (
            <Lock className="absolute top-1 right-1 w-3 h-3 text-white/50" />
          )}
        </div>
      );
    }

    if (element.type === "packshot" || element.type === "logo") {
      const relevantAssets = element.type === "packshot" 
        ? assets.filter(a => inputs.packshot_ids.includes(a.id))
        : inputs.logo_id ? [assets.find(a => a.id === inputs.logo_id)].filter(Boolean) : [];
      
      const assetToShow = relevantAssets[0];

      return (
        <div
          key={element.id}
          style={{
            ...style,
            backgroundColor: "rgba(255,255,255,0.05)",
            borderRadius: `${8 * zoom}px`,
            border: `${2 * zoom}px dashed rgba(255,255,255,0.2)`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
          onClick={() => !element.locked && setSelectedElementId(element.id)}
          data-testid={`canvas-element-${element.id}`}
        >
          {assetToShow ? (
            <img
              src={assetToShow.data_url}
              alt=""
              style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
            />
          ) : (
            <div className="text-center text-white/30">
              <ImageIcon style={{ width: 24 * zoom, height: 24 * zoom }} />
              <div style={{ fontSize: 10 * zoom }}>
                {element.type === "packshot" ? "Packshot" : "Logo"}
              </div>
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="h-screen bg-[#0a0a0b] flex flex-col overflow-hidden">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-[#0a0a0b] px-4 py-3 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-4">
          <Link to={`/project/${projectId}`}>
            <Button variant="ghost" size="sm" className="text-zinc-400 hover:text-white">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
          </Link>
          <div className="h-6 w-px bg-zinc-800" />
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-500" />
            <span className="font-semibold font-['Space_Grotesk']">
              {project?.name} - Creative Builder
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={handleGenerate}
            disabled={generating}
            className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
            data-testid="generate-btn"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4 mr-2" />
            )}
            {generating ? "Generating..." : "Generate with AI"}
          </Button>

          {creative && (
            <Button
              onClick={() => handleExport("png")}
              disabled={exporting || !currentLayout?.is_valid}
              variant="outline"
              className="border-zinc-700"
              data-testid="export-btn"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Download className="w-4 h-4 mr-2" />
              )}
              Export
            </Button>
          )}
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar - Inputs */}
        <div className="w-80 border-r border-zinc-800 bg-[#0f0f12] flex flex-col">
          <ScrollArea className="flex-1">
            <div className="p-4 space-y-6">
              {/* Format Selection */}
              <div>
                <Label className="text-xs text-zinc-400 uppercase tracking-wide mb-3 block">
                  Format
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {FORMAT_OPTIONS.map((format) => (
                    <button
                      key={format.value}
                      onClick={() => setInputs((p) => ({ ...p, format_type: format.value }))}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        inputs.format_type === format.value
                          ? "border-blue-500 bg-blue-500/10"
                          : "border-zinc-800 hover:border-zinc-700"
                      }`}
                      data-testid={`format-${format.value}`}
                    >
                      <format.icon className="w-4 h-4 mb-1 text-zinc-400" />
                      <div className="text-sm font-medium">{format.label}</div>
                      <div className="text-xs text-zinc-500">{format.value}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Inputs */}
              <Accordion type="multiple" defaultValue={["text", "assets", "colors"]} className="space-y-2">
                <AccordionItem value="text" className="border-zinc-800">
                  <AccordionTrigger className="text-sm font-medium py-3">
                    <div className="flex items-center gap-2">
                      <Type className="w-4 h-4 text-zinc-400" />
                      Text & Copy
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-4 pt-2">
                    <div>
                      <Label className="text-xs text-zinc-500">Headline</Label>
                      <Input
                        value={inputs.headline}
                        onChange={(e) => setInputs((p) => ({ ...p, headline: e.target.value }))}
                        placeholder="Summer Sale!"
                        className="mt-1 bg-zinc-900 border-zinc-800"
                        data-testid="headline-input"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-zinc-500">Sub-headline</Label>
                      <Input
                        value={inputs.sub_headline}
                        onChange={(e) => setInputs((p) => ({ ...p, sub_headline: e.target.value }))}
                        placeholder="Limited time offer"
                        className="mt-1 bg-zinc-900 border-zinc-800"
                        data-testid="subheadline-input"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-zinc-500">Price</Label>
                      <Input
                        value={inputs.price}
                        onChange={(e) => setInputs((p) => ({ ...p, price: e.target.value }))}
                        placeholder="$29.99"
                        className="mt-1 bg-zinc-900 border-zinc-800"
                        data-testid="price-input"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-zinc-500">Promotion End Date (DD/MM)</Label>
                      <Input
                        value={inputs.promotion_end_date}
                        onChange={(e) => setInputs((p) => ({ ...p, promotion_end_date: e.target.value }))}
                        placeholder="31/12"
                        className="mt-1 bg-zinc-900 border-zinc-800"
                        data-testid="promo-date-input"
                      />
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="assets" className="border-zinc-800">
                  <AccordionTrigger className="text-sm font-medium py-3">
                    <div className="flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-zinc-400" />
                      Assets
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-4 pt-2">
                    {/* Packshots */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <Label className="text-xs text-zinc-500">Packshots (max 3)</Label>
                        <span className="text-xs text-zinc-600">{inputs.packshot_ids.length}/3</span>
                      </div>
                      
                      <div className="grid grid-cols-3 gap-2 mb-2">
                        {assets
                          .filter((a) => a.asset_type === "packshot")
                          .slice(0, 6)
                          .map((asset) => (
                            <div
                              key={asset.id}
                              className={`aspect-square rounded-lg overflow-hidden relative cursor-pointer border-2 transition-colors ${
                                inputs.packshot_ids.includes(asset.id)
                                  ? "border-blue-500"
                                  : "border-transparent hover:border-zinc-700"
                              }`}
                              onClick={() => {
                                if (inputs.packshot_ids.includes(asset.id)) {
                                  setInputs((p) => ({
                                    ...p,
                                    packshot_ids: p.packshot_ids.filter((id) => id !== asset.id),
                                  }));
                                } else if (inputs.packshot_ids.length < 3) {
                                  setInputs((p) => ({
                                    ...p,
                                    packshot_ids: [...p.packshot_ids, asset.id],
                                  }));
                                }
                              }}
                              data-testid={`packshot-asset-${asset.id}`}
                            >
                              <img
                                src={asset.data_url}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteAsset(asset.id);
                                }}
                                className="absolute top-1 right-1 w-5 h-5 bg-black/70 rounded-full flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
                              >
                                <Trash2 className="w-3 h-3 text-red-400" />
                              </button>
                            </div>
                          ))}
                      </div>

                      <div className="flex gap-2">
                        <label className="flex-1">
                          <div className="upload-zone py-3 text-xs">
                            <Upload className="w-4 h-4 mx-auto mb-1 text-zinc-500" />
                            <span className="text-zinc-500">Upload</span>
                          </div>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(e) => handleFileUpload(e, "packshot")}
                            disabled={uploading}
                            data-testid="packshot-upload"
                          />
                        </label>
                        <label className="flex-1">
                          <div className="upload-zone py-3 text-xs bg-purple-500/10 border-purple-500/30 hover:border-purple-500/50">
                            <Wand2 className="w-4 h-4 mx-auto mb-1 text-purple-400" />
                            <span className="text-purple-400">Remove BG</span>
                          </div>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleRemoveBackground}
                            disabled={uploading}
                            data-testid="remove-bg-upload"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Logo */}
                    <div>
                      <Label className="text-xs text-zinc-500 mb-2 block">Logo</Label>
                      <div className="grid grid-cols-3 gap-2 mb-2">
                        {assets
                          .filter((a) => a.asset_type === "logo")
                          .slice(0, 3)
                          .map((asset) => (
                            <div
                              key={asset.id}
                              className={`aspect-square rounded-lg overflow-hidden relative cursor-pointer border-2 transition-colors ${
                                inputs.logo_id === asset.id
                                  ? "border-blue-500"
                                  : "border-transparent hover:border-zinc-700"
                              }`}
                              onClick={() => setInputs((p) => ({
                                ...p,
                                logo_id: p.logo_id === asset.id ? null : asset.id,
                              }))}
                              data-testid={`logo-asset-${asset.id}`}
                            >
                              <img
                                src={asset.data_url}
                                alt=""
                                className="w-full h-full object-contain bg-zinc-900"
                              />
                            </div>
                          ))}
                      </div>
                      <label>
                        <div className="upload-zone py-3 text-xs">
                          <Upload className="w-4 h-4 mx-auto mb-1 text-zinc-500" />
                          <span className="text-zinc-500">Upload Logo</span>
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFileUpload(e, "logo")}
                          disabled={uploading}
                          data-testid="logo-upload"
                        />
                      </label>
                    </div>

                    {/* Background */}
                    <div>
                      <Label className="text-xs text-zinc-500 mb-2 block">Background</Label>
                      <div className="grid grid-cols-3 gap-2 mb-2">
                        {assets
                          .filter((a) => a.asset_type === "background")
                          .slice(0, 3)
                          .map((asset) => (
                            <div
                              key={asset.id}
                              className={`aspect-video rounded-lg overflow-hidden relative cursor-pointer border-2 transition-colors ${
                                inputs.background_id === asset.id
                                  ? "border-blue-500"
                                  : "border-transparent hover:border-zinc-700"
                              }`}
                              onClick={() => setInputs((p) => ({
                                ...p,
                                background_id: p.background_id === asset.id ? null : asset.id,
                              }))}
                            >
                              <img
                                src={asset.data_url}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ))}
                      </div>
                      <label>
                        <div className="upload-zone py-3 text-xs">
                          <Upload className="w-4 h-4 mx-auto mb-1 text-zinc-500" />
                          <span className="text-zinc-500">Upload Background</span>
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFileUpload(e, "background")}
                          disabled={uploading}
                          data-testid="background-upload"
                        />
                      </label>
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="colors" className="border-zinc-800">
                  <AccordionTrigger className="text-sm font-medium py-3">
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-zinc-400" />
                      Colors
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-4 pt-2">
                    <div>
                      <Label className="text-xs text-zinc-500 mb-2 block">Background Color</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={inputs.background_color}
                          onChange={(e) => setInputs((p) => ({ ...p, background_color: e.target.value }))}
                          className="w-10 h-10 rounded-lg border-0 cursor-pointer"
                          data-testid="bg-color-picker"
                        />
                        <Input
                          value={inputs.background_color}
                          onChange={(e) => setInputs((p) => ({ ...p, background_color: e.target.value }))}
                          className="flex-1 bg-zinc-900 border-zinc-800 font-mono text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <Label className="text-xs text-zinc-500 mb-2 block">Brand Colors</Label>
                      <div className="flex flex-wrap gap-2">
                        {DEFAULT_COLORS.map((color) => (
                          <button
                            key={color}
                            onClick={() => {
                              if (!inputs.brand_colors.includes(color)) {
                                setInputs((p) => ({
                                  ...p,
                                  brand_colors: [...p.brand_colors.slice(0, 4), color],
                                }));
                              }
                            }}
                            className={`w-8 h-8 rounded-lg border-2 transition-transform hover:scale-110 ${
                              inputs.brand_colors.includes(color) ? "border-white" : "border-transparent"
                            }`}
                            style={{ backgroundColor: color }}
                            data-testid={`brand-color-${color}`}
                          />
                        ))}
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          </ScrollArea>
        </div>

        {/* Main Canvas Area */}
        <div className="flex-1 flex flex-col bg-[#0a0a0b] overflow-hidden">
          {/* Canvas Toolbar */}
          <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800 bg-[#0f0f12]">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSafeZones(!showSafeZones)}
                className={showSafeZones ? "text-blue-400" : "text-zinc-500"}
                data-testid="toggle-safe-zones"
              >
                {showSafeZones ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                <span className="ml-1 text-xs">Safe Zones</span>
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setZoom(Math.max(0.25, zoom - 0.1))}
                disabled={zoom <= 0.25}
              >
                <ZoomOut className="w-4 h-4" />
              </Button>
              <span className="text-xs text-zinc-500 w-12 text-center">{Math.round(zoom * 100)}%</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setZoom(Math.min(1, zoom + 0.1))}
                disabled={zoom >= 1}
              >
                <ZoomIn className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Canvas */}
          <div className="flex-1 overflow-auto p-8 flex items-center justify-center">
            {!creative ? (
              <div className="text-center">
                <div className="w-20 h-20 rounded-2xl bg-zinc-800/50 flex items-center justify-center mx-auto mb-4">
                  <Wand2 className="w-10 h-10 text-zinc-600" />
                </div>
                <h3 className="text-lg font-semibold mb-2">Ready to Create</h3>
                <p className="text-zinc-400 mb-6 max-w-sm">
                  Fill in your content and click "Generate with AI" to create your creative layouts
                </p>
              </div>
            ) : (
              <div
                ref={canvasRef}
                className="relative shadow-2xl"
                style={{
                  width: `${formatConfig.width * zoom}px`,
                  height: `${formatConfig.height * zoom}px`,
                  backgroundColor: currentLayout?.background_color || inputs.background_color,
                }}
                data-testid="creative-canvas"
              >
                {/* Background Image */}
                {inputs.background_id && (
                  <img
                    src={assets.find((a) => a.id === inputs.background_id)?.data_url}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}

                {/* Safe Zones */}
                {showSafeZones && (
                  <>
                    <div
                      className="safe-zone"
                      style={{ top: 0, height: `${safeZone.top * zoom}px` }}
                    >
                      <span className="safe-zone-label" style={{ top: 4, fontSize: 10 * zoom }}>
                        Safe Zone
                      </span>
                    </div>
                    <div
                      className="safe-zone"
                      style={{ bottom: 0, height: `${safeZone.bottom * zoom}px` }}
                    >
                      <span className="safe-zone-label" style={{ bottom: 4, fontSize: 10 * zoom }}>
                        Safe Zone
                      </span>
                    </div>
                  </>
                )}

                {/* Elements */}
                {currentLayout?.elements?.map(renderElement)}
              </div>
            )}
          </div>

          {/* Layout Variations */}
          {creative && creative.layouts.length > 1 && (
            <div className="border-t border-zinc-800 p-4 bg-[#0f0f12]">
              <Label className="text-xs text-zinc-400 mb-3 block">Layout Variations</Label>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {creative.layouts.map((layout, index) => (
                  <button
                    key={layout.id}
                    onClick={() => setSelectedLayoutIndex(index)}
                    className={`flex-shrink-0 w-24 rounded-lg overflow-hidden border-2 transition-colors ${
                      selectedLayoutIndex === index
                        ? "border-blue-500"
                        : "border-zinc-800 hover:border-zinc-700"
                    }`}
                    data-testid={`layout-variant-${index}`}
                  >
                    <div
                      className="aspect-square"
                      style={{ backgroundColor: layout.background_color || "#1a1a2e" }}
                    >
                      <div className="w-full h-full flex items-center justify-center">
                        <span className="text-xs text-white/50">
                          {layout.name || `Layout ${index + 1}`}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar - Properties & Validation */}
        <div className="w-72 border-l border-zinc-800 bg-[#0f0f12] flex flex-col">
          <ScrollArea className="flex-1">
            <div className="p-4 space-y-6">
              {/* Validation Status */}
              {currentLayout && (
                <div>
                  <Label className="text-xs text-zinc-400 uppercase tracking-wide mb-3 block">
                    Validation
                  </Label>
                  
                  {currentLayout.is_valid ? (
                    <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                      <CheckCircle className="w-4 h-4" />
                      <span className="text-sm">Ready to export</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {currentLayout.validation_errors?.map((error, i) => (
                        <div
                          key={i}
                          className="validation-error flex items-start gap-2"
                          data-testid={`validation-error-${i}`}
                        >
                          <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                          <span>{error.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {currentLayout.validation_warnings?.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {currentLayout.validation_warnings.map((warning, i) => (
                        <div
                          key={i}
                          className="validation-warning flex items-start gap-2"
                          data-testid={`validation-warning-${i}`}
                        >
                          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                          <span>{warning.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Selected Element Properties */}
              {selectedElementId && currentLayout && (
                <div>
                  <Label className="text-xs text-zinc-400 uppercase tracking-wide mb-3 block">
                    Element Properties
                  </Label>
                  {(() => {
                    const element = currentLayout.elements.find((e) => e.id === selectedElementId);
                    if (!element) return null;

                    return (
                      <div className="space-y-4">
                        <div className="text-sm text-zinc-300 font-medium capitalize">
                          {element.type}
                          {element.locked && (
                            <span className="ml-2 text-xs text-amber-500">(Locked)</span>
                          )}
                        </div>

                        {(element.type === "headline" || element.type === "subheadline" || element.type === "price") && (
                          <>
                            <div>
                              <Label className="text-xs text-zinc-500">Text</Label>
                              <Input
                                value={element.content || ""}
                                onChange={(e) => updateElement(element.id, { content: e.target.value })}
                                className="mt-1 bg-zinc-900 border-zinc-800"
                                disabled={element.locked}
                                data-testid="element-content-input"
                              />
                            </div>
                            <div>
                              <Label className="text-xs text-zinc-500">Font Size</Label>
                              <div className="flex items-center gap-2 mt-1">
                                <Slider
                                  value={[element.font_size || 48]}
                                  onValueChange={([val]) => updateElement(element.id, { font_size: val })}
                                  min={12}
                                  max={96}
                                  step={2}
                                  disabled={element.locked}
                                  className="flex-1"
                                />
                                <span className="text-xs text-zinc-500 w-8">{element.font_size || 48}</span>
                              </div>
                            </div>
                            <div>
                              <Label className="text-xs text-zinc-500">Color</Label>
                              <div className="flex items-center gap-2 mt-1">
                                <input
                                  type="color"
                                  value={element.color || "#ffffff"}
                                  onChange={(e) => updateElement(element.id, { color: e.target.value })}
                                  className="w-8 h-8 rounded border-0 cursor-pointer"
                                  disabled={element.locked}
                                />
                                <Input
                                  value={element.color || "#ffffff"}
                                  onChange={(e) => updateElement(element.id, { color: e.target.value })}
                                  className="flex-1 bg-zinc-900 border-zinc-800 font-mono text-xs"
                                  disabled={element.locked}
                                />
                              </div>
                            </div>
                          </>
                        )}

                        {element.type === "valuetile" && (
                          <div>
                            <Label className="text-xs text-zinc-500">Background Color</Label>
                            <div className="flex items-center gap-2 mt-1">
                              <input
                                type="color"
                                value={element.background_color || "#e94560"}
                                onChange={(e) => updateElement(element.id, { background_color: e.target.value })}
                                className="w-8 h-8 rounded border-0 cursor-pointer"
                                disabled={element.locked}
                              />
                              <Input
                                value={element.background_color || "#e94560"}
                                onChange={(e) => updateElement(element.id, { background_color: e.target.value })}
                                className="flex-1 bg-zinc-900 border-zinc-800 font-mono text-xs"
                                disabled={element.locked}
                              />
                            </div>
                          </div>
                        )}

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedElementId(null)}
                          className="w-full text-zinc-500"
                        >
                          Deselect
                        </Button>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Export Options */}
              {creative && (
                <div>
                  <Label className="text-xs text-zinc-400 uppercase tracking-wide mb-3 block">
                    Export Options
                  </Label>
                  <div className="space-y-2">
                    <Button
                      onClick={() => handleExport("png")}
                      disabled={exporting || !currentLayout?.is_valid}
                      variant="outline"
                      className="w-full justify-start border-zinc-800"
                      data-testid="export-png-btn"
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Export as PNG
                    </Button>
                    <Button
                      onClick={() => handleExport("jpg")}
                      disabled={exporting || !currentLayout?.is_valid}
                      variant="outline"
                      className="w-full justify-start border-zinc-800"
                      data-testid="export-jpg-btn"
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Export as JPG
                    </Button>
                  </div>
                  <p className="text-xs text-zinc-500 mt-2">
                    Exports will be optimized for &lt;500KB
                  </p>
                </div>
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
