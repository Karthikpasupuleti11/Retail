import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/App";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Layers, Wand2, Shield, Download, ArrowRight, CheckCircle } from "lucide-react";

export default function Landing() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard");
    }
  }, [user, loading, navigate]);

  const features = [
    {
      icon: <Wand2 className="w-6 h-6" />,
      title: "AI-Powered Design",
      description: "Generate professional ad creatives automatically with Gemini AI"
    },
    {
      icon: <Shield className="w-6 h-6" />,
      title: "Compliance Built-in",
      description: "Automatic validation against retailer guidelines and brand rules"
    },
    {
      icon: <Layers className="w-6 h-6" />,
      title: "Multiple Formats",
      description: "Create ads for all platforms: 1:1, 9:16, 4:5, and 1.9:1"
    },
    {
      icon: <Download className="w-6 h-6" />,
      title: "Optimized Export",
      description: "Export high-quality creatives under 500KB for any platform"
    }
  ];

  const steps = [
    "Upload your product images & logo",
    "Add your headline, price & brand colors",
    "AI generates multiple layout options",
    "Edit & customize in visual editor",
    "Export retailer-compliant creatives"
  ];

  return (
    <div className="min-h-screen bg-[#0a0a0b]">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <span className="font-semibold text-lg font-['Space_Grotesk']">Creative Builder</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/login">
              <Button variant="ghost" data-testid="login-nav-btn">Sign In</Button>
            </Link>
            <Link to="/register">
              <Button data-testid="get-started-nav-btn" className="bg-blue-600 hover:bg-blue-700">
                Get Started
              </Button>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-32 pb-20 px-6">
        <div className="max-w-5xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-sm mb-8">
            <Wand2 className="w-4 h-4" />
            AI-Powered Retail Media Creative Tool
          </div>
          
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold font-['Space_Grotesk'] leading-tight mb-6">
            Create Retailer-Compliant
            <span className="block gradient-text">Ad Creatives in Minutes</span>
          </h1>
          
          <p className="text-lg text-zinc-400 max-w-2xl mx-auto mb-10">
            Transform your product images into professional advertising creatives.
            AI-powered design meets automatic compliance validation.
          </p>
          
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link to="/register">
              <Button 
                size="lg" 
                data-testid="hero-get-started-btn"
                className="bg-blue-600 hover:bg-blue-700 text-base px-8 py-6 rounded-xl"
              >
                Start Creating Free
                <ArrowRight className="w-5 h-5 ml-2" />
              </Button>
            </Link>
            <Link to="/login">
              <Button 
                variant="outline" 
                size="lg"
                data-testid="hero-sign-in-btn"
                className="text-base px-8 py-6 rounded-xl border-zinc-700 hover:bg-zinc-800"
              >
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Demo Preview */}
      <section className="py-16 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="relative rounded-2xl border border-zinc-800 overflow-hidden bg-zinc-900/50">
            <div className="aspect-video bg-gradient-to-br from-zinc-900 to-zinc-800 flex items-center justify-center">
              <div className="grid grid-cols-3 gap-6 p-8 max-w-4xl">
                {/* Preview Cards */}
                <div className="aspect-square rounded-xl bg-gradient-to-br from-blue-600/20 to-purple-600/20 border border-white/10 flex items-center justify-center">
                  <span className="text-sm text-zinc-400">1:1</span>
                </div>
                <div className="aspect-[9/16] row-span-2 rounded-xl bg-gradient-to-br from-emerald-600/20 to-teal-600/20 border border-white/10 flex items-center justify-center">
                  <span className="text-sm text-zinc-400">9:16</span>
                </div>
                <div className="aspect-[4/5] rounded-xl bg-gradient-to-br from-amber-600/20 to-orange-600/20 border border-white/10 flex items-center justify-center">
                  <span className="text-sm text-zinc-400">4:5</span>
                </div>
                <div className="aspect-[1.9/1] col-span-1 rounded-xl bg-gradient-to-br from-rose-600/20 to-pink-600/20 border border-white/10 flex items-center justify-center">
                  <span className="text-sm text-zinc-400">1.9:1</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 px-6">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl font-bold font-['Space_Grotesk'] text-center mb-4">
            Everything You Need
          </h2>
          <p className="text-zinc-400 text-center mb-12 max-w-2xl mx-auto">
            Professional creative tools designed for advertisers who need speed, compliance, and quality.
          </p>
          
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feature, i) => (
              <div 
                key={i} 
                className="card hover:border-blue-500/30"
                data-testid={`feature-card-${i}`}
              >
                <div className="w-12 h-12 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400 mb-4">
                  {feature.icon}
                </div>
                <h3 className="font-semibold text-lg mb-2 font-['Space_Grotesk']">{feature.title}</h3>
                <p className="text-sm text-zinc-400">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-20 px-6 bg-zinc-900/30">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold font-['Space_Grotesk'] text-center mb-4">
            How It Works
          </h2>
          <p className="text-zinc-400 text-center mb-12">
            From upload to export in 5 simple steps
          </p>
          
          <div className="space-y-4">
            {steps.map((step, i) => (
              <div 
                key={i} 
                className="flex items-center gap-4 p-4 rounded-xl bg-zinc-900/50 border border-zinc-800"
                data-testid={`step-${i}`}
              >
                <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center font-bold text-sm">
                  {i + 1}
                </div>
                <span className="text-zinc-200">{step}</span>
                <CheckCircle className="w-5 h-5 text-emerald-500 ml-auto" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-6">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl font-bold font-['Space_Grotesk'] mb-4">
            Ready to Create?
          </h2>
          <p className="text-zinc-400 mb-8">
            Join advertisers creating compliant, professional creatives with AI.
          </p>
          <Link to="/register">
            <Button 
              size="lg" 
              data-testid="cta-get-started-btn"
              className="bg-blue-600 hover:bg-blue-700 text-base px-8 py-6 rounded-xl"
            >
              Get Started Free
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-800 py-8 px-6">
        <div className="max-w-6xl mx-auto flex items-center justify-between text-sm text-zinc-500">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5" />
            <span>Creative Builder</span>
          </div>
          <span>Built with AI for Retail Media</span>
        </div>
      </footer>
    </div>
  );
}
