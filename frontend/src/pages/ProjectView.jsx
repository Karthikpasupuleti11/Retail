import { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api } from "@/App";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { 
  Layers, Plus, ArrowLeft, Trash2, Image as ImageIcon,
  Calendar, MoreVertical, Eye
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function ProjectView() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [creatives, setCreatives] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchProjectData();
  }, [projectId]);

  const fetchProjectData = async () => {
    try {
      const [projectRes, creativesRes] = await Promise.all([
        api.get(`/projects/${projectId}`),
        api.get(`/projects/${projectId}/creatives`),
      ]);
      setProject(projectRes.data);
      setCreatives(creativesRes.data);
    } catch (err) {
      toast.error("Failed to load project");
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const getFormatLabel = (format) => {
    const labels = {
      "1:1": "Square (1:1)",
      "9:16": "Stories (9:16)",
      "4:5": "Portrait (4:5)",
      "1.9:1": "Landscape (1.9:1)",
    };
    return labels[format] || format;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b]">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-[#0a0a0b]/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/dashboard">
              <Button variant="ghost" size="sm" className="text-zinc-400 hover:text-white">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>
            </Link>
            <div className="h-6 w-px bg-zinc-800"></div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                <Layers className="w-5 h-5 text-white" />
              </div>
              <span className="font-semibold font-['Space_Grotesk']">{project?.name}</span>
            </div>
          </div>

          <Link to={`/builder/${projectId}`}>
            <Button className="bg-blue-600 hover:bg-blue-700" data-testid="new-creative-btn">
              <Plus className="w-4 h-4 mr-2" />
              New Creative
            </Button>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Project Info */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold font-['Space_Grotesk'] mb-2">{project?.name}</h1>
          {project?.description && (
            <p className="text-zinc-400">{project.description}</p>
          )}
          <div className="flex items-center gap-2 mt-2 text-sm text-zinc-500">
            <Calendar className="w-4 h-4" />
            Created {formatDate(project?.created_at)}
          </div>
        </div>

        {/* Creatives Grid */}
        <div className="mb-6">
          <h2 className="text-lg font-semibold font-['Space_Grotesk'] mb-4">Creatives</h2>
        </div>

        {creatives.length === 0 ? (
          <div className="text-center py-20 bg-zinc-900/30 rounded-2xl border border-zinc-800">
            <div className="w-16 h-16 rounded-2xl bg-zinc-800 flex items-center justify-center mx-auto mb-4">
              <ImageIcon className="w-8 h-8 text-zinc-500" />
            </div>
            <h3 className="text-lg font-semibold mb-2">No creatives yet</h3>
            <p className="text-zinc-400 mb-6">Start building your first creative for this project</p>
            <Link to={`/builder/${projectId}`}>
              <Button className="bg-blue-600 hover:bg-blue-700" data-testid="empty-new-creative-btn">
                <Plus className="w-4 h-4 mr-2" />
                Create First Creative
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {creatives.map((creative) => (
              <div
                key={creative.id}
                className="card group"
                data-testid={`creative-card-${creative.id}`}
              >
                <Link to={`/builder/${projectId}/${creative.id}`} className="block">
                  {/* Preview */}
                  <div className="aspect-square bg-gradient-to-br from-zinc-800 to-zinc-900 rounded-lg mb-4 flex items-center justify-center overflow-hidden relative">
                    <div
                      className="w-full h-full flex items-center justify-center"
                      style={{ backgroundColor: creative.layouts?.[0]?.background_color || "#1a1a2e" }}
                    >
                      <span className="text-xs text-white/50">
                        {getFormatLabel(creative.input_data?.format_type)}
                      </span>
                    </div>
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Eye className="w-6 h-6 text-white" />
                    </div>
                  </div>

                  {/* Info */}
                  <div className="space-y-1">
                    <h3 className="font-medium truncate group-hover:text-blue-400 transition-colors">
                      {creative.input_data?.headline || "Untitled Creative"}
                    </h3>
                    <p className="text-sm text-zinc-500">
                      {getFormatLabel(creative.input_data?.format_type)}
                    </p>
                  </div>
                </Link>

                {/* Actions */}
                <div className="flex items-center justify-between pt-3 mt-3 border-t border-zinc-800">
                  <span className="text-xs text-zinc-500">
                    {formatDate(creative.created_at)}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                        <MoreVertical className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="bg-zinc-900 border-zinc-800">
                      <DropdownMenuItem
                        onClick={() => navigate(`/builder/${projectId}/${creative.id}`)}
                        className="cursor-pointer"
                      >
                        <Eye className="w-4 h-4 mr-2" />
                        Edit
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
