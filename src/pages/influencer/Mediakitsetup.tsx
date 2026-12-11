import StudioInquiryPreview from "@/components/influencer/StudioInquiryPreview";
import StudioCampaignArt from "@/components/influencer/StudioCampaignArt";
/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Upload,
  Sparkles,
  Check,
  X,
  AlertCircle,
  Trash2,
  ArrowRight,
  Link as LinkIcon,
  Play,
  Camera,
  Eye,
  Heart,
  CheckCircle2,
  Plus,
  Edit3,
  Briefcase,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { formatNumber, parseFormattedNumber } from "@/utils/Formatnumbers";
import { useNavigate } from "react-router-dom";
import { Share2, Download } from "lucide-react";

interface PortfolioItem {
  id?: string;
  instagram_post_url: string;
  content_url: string;
  thumbnail_url?: string;
  content_type: "image" | "video";
  caption?: string;
  reach_count?: number;
  engagement_count?: number;
  display_order: number;
}

interface Service {
  name: string;
  description: string;
  price: string;
}

// Predefined service templates
const SERVICE_TEMPLATES: Service[] = [
  {
    name: "Single Reel",
    description: "Cinematic vertical video (up to 60s) with trending audio and professional editing.",
    price: "Custom",
  },
  {
    name: "Story Set",
    description: "Sequence of 3-5 stories with swipe-up links and direct audience engagement.",
    price: "Custom",
  },
  {
    name: "UGC Content",
    description: "Raw video clips and photos for brand's own marketing and paid ads.",
    price: "Custom",
  },
  {
    name: "Static Post",
    description: "High-quality image post with caption and engagement strategy.",
    price: "Custom",
  },
  {
    name: "Carousel Post",
    description: "Multi-image post with cohesive storytelling and high engagement.",
    price: "Custom",
  },
  {
    name: "Product Review",
    description: "In-depth product review with honest feedback and recommendations.",
    price: "Custom",
  },
  {
    name: "Brand Integration",
    description: "Seamless brand integration in organic content that resonates with audience.",
    price: "Custom",
  },
  {
    name: "Long-form Video",
    description: "IGTV or YouTube video with detailed product showcase or brand story.",
    price: "Custom",
  },
];

/**
 * Media Kit Setup Component - Premium Design with Services
 */
const MediaKitSetup = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { theme, themeKey } = useInfluencerTheme();

  const [preview, setPreview] = useState(false);
  const [inquiryPreview, setInquiryPreview] = useState(false);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<any>(null);

  // Form data
  const [profileImage, setProfileImage] = useState<File | null>(null);
  const [profileImageUrl, setProfileImageUrl] = useState<string>("");
  const [bio, setBio] = useState("");
  const [portfolioItems, setPortfolioItems] = useState<PortfolioItem[]>([]);
  const [services, setServices] = useState<Service[]>([]);

  // Instagram link input
  const [instagramLink, setInstagramLink] = useState("");
  const [isAddingLink, setIsAddingLink] = useState(false);
  const [currentLinkViews, setCurrentLinkViews] = useState("");
  const [currentLinkLikes, setCurrentLinkLikes] = useState("");

  // Custom service creation
  const [isCreatingCustomService, setIsCreatingCustomService] = useState(false);
  const [customService, setCustomService] = useState<Service>({
    name: "",
    description: "",
    price: "Custom",
  });

  useEffect(() => {
    loadExistingProfile();
  }, [user]);

  const loadExistingProfile = async () => {
    try {
      const { data: influencerData } = (await supabase
        .from("influencer_profiles")
        .select("id, user_id, instagram_handle, profile_image_url, media_kit_bio, services, media_kit_completed, media_kit_enabled, profile_completed, custom_data, portfolio_theme")
        .eq("user_id", user?.id)
        .single()) as any;

      if (influencerData) {
        // Restriction: Magic link users must complete account setup first
        if (influencerData.custom_data?.created_via === 'magic_link' && !influencerData.profile_completed) {
          toast.error("Please complete your account setup first");
          navigate("/dashboard");
          return;
        }

        setProfile(influencerData);
        setProfileImageUrl(influencerData.profile_image_url || "");
        setBio(influencerData.media_kit_bio || "");
        setServices(influencerData.services || []);

        // Load existing portfolio
        const { data: portfolioData } = await supabase
          .from("portfolio_content")
          .select("*")
          .eq("influencer_id", influencerData.id)
          .order("display_order");

        if (portfolioData) {
          setPortfolioItems(portfolioData.map(item => ({ ...item, content_type: item.content_type === "video" ? "video" : "image" })));
        }

      }
    } catch (error) {
      console.error("Error loading profile:", error);
    }
  };

  const uploadProfileImage = async () => {
    if (!profileImage || !profile) return null;

    try {
      const fileExt = profileImage.name.split(".").pop();
      const fileName = `${profile.id}-profile.${fileExt}`;
      const filePath = `profile-images/${fileName}`;

      const { error } = await supabase.storage
        .from("influencer-media")
        .upload(filePath, profileImage, { upsert: true });

      if (error) throw error;

      const {
        data: { publicUrl },
      } = supabase.storage.from("influencer-media").getPublicUrl(filePath);

      return publicUrl;
    } catch (error) {
      console.error("Error uploading image:", error);
      toast.error("Failed to upload image");
      return null;
    }
  };

  const extractInstagramPostData = (url: string) => {
    if (!url.includes("instagram.com")) {
      throw new Error("Please enter a valid Instagram post URL");
    }

    const contentType: "image" | "video" = url.includes("/reel/") ? "video" : "image";
    return {
      content_type: contentType,
      instagram_post_url: url,
      content_url: url,
      thumbnail_url: url,
    };
  };

  const handleStep1Submit = async () => {
    setLoading(true);
    try {
      let imageUrl = profileImageUrl;

      if (profileImage) {
        const uploadedUrl = await uploadProfileImage();
        if (!uploadedUrl) {
          setLoading(false);
          return;
        }
        imageUrl = uploadedUrl;
      }

      const { error } = await supabase
        .from("influencer_profiles")
        .update({ profile_image_url: imageUrl })
        .eq("id", profile.id);

      if (error) throw error;

      setProfileImageUrl(imageUrl);
      setEditingPhoto(false);
      toast.success("Profile image saved!");

    } catch (error) {
      console.error("Error saving profile image:", error);
      toast.error("Failed to save profile image");
    } finally {
      setLoading(false);
    }
  };

  const handleStep2Submit = async () => {
    setLoading(true);
    try {
      const { error } = await supabase
        .from("influencer_profiles")
        .update({ media_kit_bio: bio })
        .eq("id", profile.id);

      if (error) throw error;

      toast.success("Bio saved!");

    } catch (error) {
      console.error("Error saving bio:", error);
      toast.error("Failed to save bio");
    } finally {
      setLoading(false);
    }
  };

  const handleAddInstagramLink = async () => {
    if (!instagramLink.trim()) {
      toast.error("Please enter an Instagram link");
      return;
    }

    setIsAddingLink(true);
    try {
      const postData = extractInstagramPostData(instagramLink);
      const views = parseFormattedNumber(currentLinkViews) || 0;
      const likes = parseFormattedNumber(currentLinkLikes) || 0;

      const newItem: PortfolioItem = {
        ...postData,
        reach_count: views,
        engagement_count: likes,
        display_order: portfolioItems.length,
      };

      const { data, error } = await supabase
        .from("portfolio_content")
        .insert({
          influencer_id: profile.id,
          ...newItem,
        })
        .select()
        .single();

      if (error) throw error;
        //@ts-ignore
      setPortfolioItems([...portfolioItems, { ...newItem, id: data.id }]);
      setInstagramLink("");
      setCurrentLinkViews("");
      setCurrentLinkLikes("");
      toast.success("Instagram post added!");
    } catch (error: any) {
      console.error("Error adding link:", error);
      toast.error(error.message || "Failed to add Instagram link");
    } finally {
      setIsAddingLink(false);
    }
  };

  const handleRemovePortfolioItem = async (itemId: string) => {
    try {
      const { error } = await supabase
        .from("portfolio_content")
        .delete()
        .eq("id", itemId);

      if (error) throw error;

      setPortfolioItems(portfolioItems.filter((item) => item.id !== itemId));
      toast.success("Post removed");
    } catch (error) {
      console.error("Error removing item:", error);
      toast.error("Failed to remove post");
    }
  };

  const handleAddService = (template: Service) => {
    if (services.length >= 6) {
      toast.error("Maximum 6 services allowed");
      return;
    }
    setServices([...services, template]);
    toast.success("Service added!");
  };

  const handleRemoveService = (index: number) => {
    setServices(services.filter((_, i) => i !== index));
    toast.success("Service removed");
  };

  const handleAddCustomService = () => {
    if (!customService.name.trim() || !customService.description.trim()) {
      toast.error("Please fill in all service details");
      return;
    }
    if (services.length >= 6) {
      toast.error("Maximum 6 services allowed");
      return;
    }
    setServices([...services, customService]);
    setCustomService({ name: "", description: "", price: "Custom" });
    setIsCreatingCustomService(false);
    toast.success("Custom service added!");
  };



  const handleFinalSubmit = async () => {
    if (!profile?.id || loading) return;
    if (!profileImageUrl || bio.trim().length < 50 || portfolioItems.length < 3) {
      toast.error("Add a profile photo, a bio of at least 50 characters, and three Instagram posts.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.from("influencer_profiles").update({
        media_kit_enabled: true,
        media_kit_completed: true,
        media_kit_bio: bio,
        services: services.map(({ name, description, price }) => ({ name, description, price })),
        portfolio_theme: profile.portfolio_theme || "default",
      }).eq("id", profile.id);
      if (error) throw error;
      setProfile(current => ({ ...current, media_kit_enabled: true, media_kit_completed: true }));
      toast.success("Media kit published.");
    } catch {
      toast.error("Failed to publish media kit.");
    } finally {
      setLoading(false);
    }
  };
  const mediaKitUrl = `${window.location.origin}/creators/${profile?.instagram_handle}`;

  const copyMediaKitLink = () => {
    navigator.clipboard.writeText(mediaKitUrl);
    toast.success("Link copied to clipboard!");
  };



  return (
    <div className={`min-h-screen ${themeKey === 'light' ? 'bg-slate-50' : 'bg-[#050505]'} creator-bottom-space md:pb-0`}>


      <div className="studio-kit-editor creator-page relative z-10 max-w-4xl mx-auto px-4 py-6 md:py-12 space-y-6 md:space-y-8">
        <div className="studio-segments studio-lead-filter" aria-label="Media kit view">
          <button type="button" className="studio-segment-button" aria-pressed={!preview} onClick={() => setPreview(false)}>Setup</button>
          <button type="button" className="studio-segment-button" aria-pressed={preview} onClick={() => setPreview(true)}>Public preview</button>
        </div>
        {preview ? <section className="studio-panel studio-kit-preview">
          <StudioCampaignArt name={profile?.instagram_handle || "Creator"} size="tile" />
          <div className="studio-avatar -mt-8 relative">
            {profileImageUrl ? <img src={profileImageUrl} alt="" /> : <span aria-hidden="true">{profile?.instagram_handle?.charAt(0).toUpperCase() || "D"}</span>}
          </div>
          <h2 className="mt-3 text-2xl font-bold">{profile?.instagram_handle ? "@" + profile.instagram_handle : "Your media kit"}</h2>
          {bio && <p className="mt-2 whitespace-pre-wrap break-words">{bio}</p>}
          <Button className="studio-button mt-4 w-full" onClick={() => setInquiryPreview(true)}>Work with me</Button>
          {inquiryPreview && <StudioInquiryPreview open onOpenChange={setInquiryPreview} name={profile?.instagram_handle || "this creator"} />}
          {profile?.media_kit_enabled && profile?.instagram_handle && <Button className="studio-button mt-4" asChild>
            <a href={mediaKitUrl} target="_blank" rel="noopener noreferrer">Open public media kit ↗</a>
          </Button>}
          {services.length > 0 && <section className="mt-5">
            <h3 className="text-lg font-bold">Services</h3>
            {services.map((service, index) => <div className="studio-preview-service" key={service.name + index}>
              <div><b>{service.name}</b><p className="studio-muted">{service.description}</p></div><span>{service.price}</span>
            </div>)}
          </section>}
          {portfolioItems.length > 0 && <section className="mt-5">
            <h3 className="mb-2 text-lg font-bold">Portfolio</h3>
            <div className="grid grid-cols-2 gap-2">
              {portfolioItems.map((item, index) => <div key={item.id ?? index} className="min-w-0">
                {item.thumbnail_url ? <img className="h-[110px] w-full rounded-[22px] object-cover" src={item.thumbnail_url} alt={item.caption || ""} /> : <StudioCampaignArt name={item.caption || item.content_type} seed={item.instagram_post_url} size="tile" />}
                {item.caption && <p className="studio-muted mt-1 break-words">{item.caption}</p>}
              </div>)}
            </div>
          </section>}
        </section> : <>
          <div className="studio-columns studio-kit-workspace"><div className="studio-kit-fields">
          {profile && (!profileImageUrl || editingPhoto) && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <Card className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200'} rounded-2xl md:rounded-3xl shadow-sm`}>
                <CardHeader>
                  <CardTitle className={`text-xl md:text-2xl ${themeKey === 'dark' ? 'text-white' : 'text-slate-900'}`}>Upload Profile Picture</CardTitle>
                  <CardDescription className={`${themeKey === 'dark' ? 'text-white/60' : 'text-slate-500'} text-sm md:text-base`}>
                    Choose a professional photo that represents your brand
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="flex flex-col items-center gap-6">
                    {/* Image Preview */}
                    <div className="relative">
                      <div className="w-32 h-32 md:w-40 md:h-40 rounded-full bg-gradient-to-br from-blue-500 to-blue-800 p-1">
                        {profileImageUrl || profileImage ? (
                          <img
                            src={
                              profileImage
                                ? URL.createObjectURL(profileImage)
                                : profileImageUrl
                            }
                            alt="Profile"
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full rounded-full bg-white/10 flex items-center justify-center text-xl sm:text-3xl md:text-4xl font-bold text-white">
                            {profile?.instagram_handle?.charAt(0).toUpperCase()}
                          </div>
                        )}
                      </div>
                      {(profileImageUrl || profileImage) && (
                        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-green-500 rounded-full p-1.5">
                          <Check className="h-4 w-4 text-white" />
                        </div>
                      )}
                    </div>

                    {/* Upload Button */}
                    <label className="cursor-pointer">
                      <div className={`px-6 py-3 ${themeKey === 'dark' ? 'bg-white/10 hover:bg-white/20 border-white/20 text-white' : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'} border rounded-xl transition-all font-semibold text-sm md:text-base flex items-center gap-2`}>
                        <Upload size={18} />
                        Choose Photo
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) setProfileImage(file);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <Button
                    onClick={handleStep1Submit}
                    disabled={loading || (!profileImage && !profileImageUrl)}
                    className={`w-full text-white font-bold py-6 rounded-xl text-base transition-all ${themeKey === 'light' ? 'bg-blue-600 hover:bg-blue-700 shadow-md hover:shadow-lg' : 'bg-gradient-to-r from-blue-600 to-blue-800 hover:from-blue-700 hover:to-blue-900'}`}
                  >
                    {loading ? "Saving…" : "Save bio"}
                    <ArrowRight className="h-5 w-5 ml-2" />
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          )}

          {/* STEP 2: Bio */}
          {profile && (
            <motion.div
              key="step2" className="studio-kit-bio"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <Card className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200'} rounded-2xl md:rounded-3xl`}>
                <CardHeader>
                  <CardTitle className={`text-xl md:text-2xl ${themeKey === 'dark' ? 'text-white' : 'text-slate-900'}`}>Write Your Bio</CardTitle>
                  <CardDescription className={`${themeKey === 'dark' ? 'text-white/60' : 'text-slate-500'} text-sm md:text-base`}>
                    Tell brands what makes you unique and why they should work with you
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <Textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="e.g., Luxury travel & lifestyle creator based in Mumbai. Helping brands tell authentic stories through cinematic storytelling and high-engagement visuals..."
                    rows={6}
                    className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white placeholder:text-white/40' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'} resize-none rounded-xl text-sm md:text-base`}
                  />
                  <div className={`flex items-center justify-between text-xs md:text-sm ${themeKey === 'dark' ? 'text-white/60' : 'text-slate-500'}`}>
                    <span>
                      {bio.length > 0 ? `${bio.length} characters` : "Start typing..."}
                    </span>
                    <span>Aim for 100-300 characters</span>
                  </div>

                  <div className="flex gap-3">

                    <Button
                      onClick={handleStep2Submit}
                      disabled={loading || bio.length < 50}
                      className={`flex-1 text-white font-bold py-6 rounded-xl transition-all ${themeKey === 'light' ? 'bg-blue-600 hover:bg-blue-700 shadow-md hover:shadow-lg' : 'bg-gradient-to-r from-blue-600 to-blue-800 hover:from-blue-700 hover:to-blue-900'}`}
                    >
                      {loading ? "Saving…" : "Save bio"}
                      <ArrowRight className="h-5 w-5 ml-2" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}

          {/* STEP 3: Portfolio */}
          {profile && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="studio-kit-portfolio space-y-6"
            >
              {/* Add Instagram Link */}
              <Card className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'} rounded-2xl md:rounded-3xl`}>
                <CardHeader>
                  <CardTitle className={`text-xl md:text-2xl ${theme.text}`}>Add Your Best Content</CardTitle>
                  <CardDescription className={theme.muted}>
                    Add links to your top 3-6 Instagram posts (minimum 3 required)
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-3">
                    <Input
                      value={instagramLink}
                      onChange={(e) => setInstagramLink(e.target.value)}
                      placeholder="https://instagram.com/p/xxxxx or /reel/xxxxx"
                      className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white placeholder:text-white/40' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'} rounded-xl h-12`}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        value={currentLinkViews}
                        onChange={(e) => setCurrentLinkViews(e.target.value)}
                        placeholder="Views (e.g., 45.2K)"
                        className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white placeholder:text-white/40' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'} rounded-xl h-12`}
                      />
                      <Input
                        value={currentLinkLikes}
                        onChange={(e) => setCurrentLinkLikes(e.target.value)}
                        placeholder="Likes (e.g., 3.2K)"
                        className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white placeholder:text-white/40' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'} rounded-xl h-12`}
                      />
                    </div>
                  </div>

                  <Button
                    onClick={handleAddInstagramLink}
                    disabled={isAddingLink || !instagramLink.trim()}
                    className={`w-full text-white font-bold py-6 rounded-xl transition-all ${themeKey === 'light' ? 'bg-blue-600 hover:bg-blue-700 shadow-md hover:shadow-lg' : 'bg-gradient-to-r from-blue-600 to-blue-800 hover:from-blue-700 hover:to-blue-900'}`}
                  >
                    {isAddingLink ? "Adding..." : "Add Post"}
                    <LinkIcon className="h-5 w-5 ml-2" />
                  </Button>
                </CardContent>
              </Card>

              {/* Portfolio Grid */}
              {portfolioItems.length > 0 ? (
                <Card className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'} rounded-2xl md:rounded-3xl`}>
                  <CardContent className="p-4 md:p-6">
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                      {portfolioItems.map((item, index) => (
                        <motion.div
                          key={item.id}
                          initial={{ opacity: 0, scale: 0.8 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: index * 0.1 }}
                          className={`relative aspect-[3/4] rounded-xl md:rounded-2xl overflow-hidden ${themeKey === 'dark' ? 'bg-gradient-to-br from-blue-600/20 to-blue-800/20 border-white/10' : 'bg-slate-50 border-slate-100'} border group`}
                        >
                          {/* Content Preview */}
                          <div className="absolute inset-0 flex items-center justify-center">
                            {item.content_type === "video" ? (
                              <Play className="h-10 w-10 md:h-12 md:w-12 text-blue-600" />
                            ) : (
                              <Camera className="h-10 w-10 md:h-12 md:w-12 text-blue-600" />
                            )}
                          </div>

                          {/* Stats Overlay */}
                          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-3">
                            <div className="flex justify-between items-center text-white text-xs">
                              <div className="flex items-center gap-1">
                                <Eye size={12} />
                                <span>{formatNumber(item.reach_count || 0)}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <Heart size={12} />
                                <span>{formatNumber(item.engagement_count || 0)}</span>
                              </div>
                            </div>
                          </div>

                          {/* Remove Button */}
                          <button
                            onClick={() => handleRemovePortfolioItem(item.id!)}
                            className="absolute top-2 right-2 bg-red-500/80 hover:bg-red-500 text-white p-1.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 size={14} />
                          </button>

                          {/* Type Badge */}
                          {item.content_type === "video" && (
                            <div className="absolute top-2 left-2 bg-black/70 backdrop-blur-sm rounded-full p-1.5">
                              <Play size={12} className="text-white" fill="white" />
                            </div>
                          )}
                        </motion.div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'} rounded-2xl md:rounded-3xl`}>
                  <CardContent className="p-4 sm:p-8 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="h-11 w-11 rounded-full bg-blue-500/10 flex items-center justify-center">
                        <LinkIcon className="h-8 w-8 text-blue-600" />
                      </div>
                      <div>
                        <h3 className={`text-lg font-bold ${theme.text} mb-1`}>
                          No posts added yet
                        </h3>
                        <p className={`text-sm ${theme.muted}`}>
                          Add at least 3 Instagram links above to build your portfolio
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}



              {portfolioItems.length < 3 && (
                <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-yellow-500 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className={`text-sm ${themeKey === 'dark' ? 'text-yellow-200' : 'text-yellow-800'} font-semibold mb-1`}>
                        Add at least 3 Instagram links to publish
                      </p>
                      <p className={`text-xs ${themeKey === 'dark' ? 'text-yellow-200/80' : 'text-yellow-700'}`}>
                        Progress: {portfolioItems.length}/3 posts added. Add{" "}
                        {3 - portfolioItems.length} more to publish.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 4: Services */}
          {profile && (
            <motion.div
              key="step4"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="studio-kit-services space-y-6"
            >
              <Card className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'} rounded-2xl md:rounded-3xl`}>
                <CardHeader>
                  <CardTitle className={`text-xl md:text-2xl ${theme.text} flex items-center gap-2`}>
                    <Briefcase className="h-6 w-6 text-blue-600" />
                    Your Services
                  </CardTitle>
                  <CardDescription className={theme.muted}>
                    Choose from our templates or create your own custom services (optional)
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Selected Services */}
                  {services.length > 0 && (
                    <div className="space-y-3">
                      <h3 className={`text-sm font-semibold ${themeKey === 'dark' ? 'text-white/80' : 'text-slate-700'}`}>Your Services ({services.length}/6)</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {services.map((service, index) => (
                           <div
                             key={index}
                             className="p-4 rounded-xl bg-gradient-to-br from-blue-500/10 to-indigo-500/10 border border-white/10 relative group"
                           >
                             <button
                               onClick={() => handleRemoveService(index)}
                               className="absolute top-2 right-2 bg-rose-500/80 hover:bg-rose-500 text-white p-1.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                             >
                               <X size={12} />
                             </button>
                             <h4 className={`font-bold ${themeKey === 'dark' ? 'text-white' : 'text-slate-900'} text-sm mb-1`}>{service.name}</h4>
                             <p className={`text-xs ${themeKey === 'dark' ? 'text-white/60' : 'text-slate-600'} line-clamp-2`}>{service.description}</p>
                             <p className="text-xs text-blue-400 font-semibold mt-2">{service.price}</p>
                           </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Service Templates */}
                  <div className="space-y-3">
                    <h3 className={`text-sm font-semibold ${themeKey === 'dark' ? 'text-white/80' : 'text-slate-700'}`}>Choose from Templates</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-2">
                      {SERVICE_TEMPLATES.map((template, index) => (
                        <button
                          key={index}
                          onClick={() => handleAddService(template)}
                          disabled={services.length >= 6}
                          className={`p-4 rounded-xl ${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'} border hover:border-blue-500/50 transition-all text-left disabled:opacity-50 disabled:cursor-not-allowed group`}
                        >
                          <div className="flex items-start justify-between mb-2">
                            <h4 className={`font-bold text-sm ${themeKey === 'dark' ? 'text-white' : 'text-slate-900'}`}>{template.name}</h4>
                            <Plus size={16} className="text-blue-400 group-hover:scale-110 transition-transform" />
                          </div>
                          <p className={`text-xs line-clamp-2 ${themeKey === 'dark' ? 'text-white/60' : 'text-slate-600'}`}>{template.description}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Custom Service */}
                  {!isCreatingCustomService ? (
                    <Button
                      onClick={() => setIsCreatingCustomService(true)}
                      className={`w-full py-4 rounded-xl bg-transparent border border-solid transition-all ${themeKey === 'dark' ? 'border-white/20 text-white hover:bg-white/10' : 'border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900'}`}
                      disabled={services.length >= 6}
                    >
                      <Plus className="h-5 w-5 mr-2" />
                      Create Custom Service
                    </Button>
                  ) : (
                    <div className={`p-4 rounded-xl ${themeKey === 'dark' ? 'bg-white/5' : 'bg-slate-50'} border border-blue-500/30 space-y-3`}>
                      <h3 className={`text-sm font-semibold flex items-center gap-2 ${themeKey === 'dark' ? 'text-white' : 'text-slate-900'}`}>
                        <Edit3 size={16} className="text-blue-400" />
                        Custom Service
                      </h3>
                      <Input
                        value={customService.name}
                        onChange={(e) => setCustomService({ ...customService, name: e.target.value })}
                        placeholder="Service Name"
                        className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white placeholder:text-white/40' : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'} rounded-xl`}
                      />
                      <Textarea
                        value={customService.description}
                        onChange={(e) => setCustomService({ ...customService, description: e.target.value })}
                        placeholder="Service Description"
                        rows={3}
                        className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white placeholder:text-white/40' : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'} resize-none rounded-xl`}
                      />
                      <Input
                        value={customService.price}
                        onChange={(e) => setCustomService({ ...customService, price: e.target.value })}
                        placeholder="Price (e.g., $500, Custom, Contact for pricing)"
                        className={`${themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white placeholder:text-white/40' : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'} rounded-xl`}
                      />
                      <div className="flex gap-2">
                        <Button
                          onClick={() => {
                            setIsCreatingCustomService(false);
                            setCustomService({ name: "", description: "", price: "Custom" });
                          }}
                          variant="ghost"
                          className={`flex-1 border border-solid transition-all ${themeKey === 'dark' ? 'border-white/20 text-white hover:bg-white/10' : 'border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900'}`}
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleAddCustomService}
                          className={`flex-1 text-white transition-all border border-transparent ${themeKey === 'light' ? 'bg-blue-600 hover:bg-blue-700 shadow-sm hover:shadow' : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700'}`}
                        >
                          Add Service
                        </Button>
                      </div>
                    </div>
                  )}



                  {services.length === 0 && (
                    <p className={`text-center text-sm ${themeKey === 'dark' ? 'text-white/40' : 'text-slate-500'}`}>
                      Services are optional. You can add them later.
                    </p>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          )}

            </div>
            <aside className="studio-side">
              <section className="studio-panel">
                <div className="studio-card-heading"><h2>Publish your media kit</h2>
                  <span className="studio-chip" data-tone={profile?.media_kit_enabled ? "good" : "warning"}>{profile?.media_kit_enabled ? "Live" : "Draft"}</span>
                </div>
                <p className="studio-muted mt-2">Add this link to your Instagram bio and share it when brands reach out.</p>
                {profile?.instagram_handle && <div className="studio-kit-url"><span>{new URL(mediaKitUrl).host + new URL(mediaKitUrl).pathname}</span></div>}
                <div className="studio-kit-actions flex-wrap">
                  {profile?.media_kit_enabled && <Button className="studio-ghost" variant="secondary" onClick={copyMediaKitLink}>Copy link</Button>}
                  <Button className="studio-button" disabled={loading || !profile} onClick={() => void handleFinalSubmit()}>
                    {loading ? "Saving…" : profile?.media_kit_enabled ? "Save changes" : "Publish media kit"}
                  </Button>
                </div>
              </section>
              {profileImageUrl && !editingPhoto && <section className="studio-panel">
                <h3 className="text-lg font-bold">Profile photo</h3>
                <div className="mt-3 flex items-center gap-3">
                  <div className="studio-avatar studio-avatar--small"><img src={profileImageUrl} alt="" /></div>
                  <Button className="studio-ghost" variant="secondary" onClick={() => setEditingPhoto(true)}>Change photo</Button>
                </div>
              </section>}
            </aside>
          </div>
        </>}

        <div className="text-center pt-8">
          <button
            onClick={() => navigate("/dashboard")}
            className={`${theme.muted} hover:text-blue-500 text-sm transition-colors font-bold flex items-center justify-center mx-auto gap-2 group`}
          >
            <span className="group-hover:-translate-x-1 transition-transform">←</span> Back to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};

export default MediaKitSetup;
