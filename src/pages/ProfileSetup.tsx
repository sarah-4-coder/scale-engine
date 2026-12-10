/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { readCreatorContacts, saveOnboardingDiscoveryContact } from "@/lib/creatorContacts";
import { OnboardingDiscoveryContact } from "@/components/influencer/OnboardingDiscoveryContact";
import { readCreatorPayoutDetails } from "@/lib/creatorPayoutDetails";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { markProfileCompleted } from "@/lib/profileStatus";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import confetti from "canvas-confetti";
import {
  Upload,
  Camera,
  X,
  Loader2,
  Instagram,
  Tag,
} from "lucide-react";
import { cn } from "@/lib/utils";
import "@/styles/auth-pages.css";

/* ------------------------
   HELPERS
------------------------ */
const normalizeLabel = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

const normalizeInstagramHandle = (value: string) => {
  const handle = value.trim().replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, "")
    .replace(/^@/, "").replace(/\/?(?:[?#].*)?$/, "");
  return /^[a-z0-9._]{1,30}$/i.test(handle) ? handle.toLowerCase() : null;
};

const isFollowerCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647;

const parseFollowers = (input: string): number | null => {
  const value = input.trim().toLowerCase().replace(/,/g, "");
  if (!/^(?:\d+|\d+(?:\.\d+)?[km])$/.test(value)) return null;
  const multiplier = value.endsWith("k") ? 1_000 : value.endsWith("m") ? 1_000_000 : 1;
  const count = Math.round(Number(value.replace(/[km]$/, "")) * multiplier);
  return isFollowerCount(count) ? count : null;
};

const DEFAULT_CITIES = ["Delhi", "Mumbai", "Bengaluru", "Hyderabad", "Chennai"];
const DEFAULT_STATES = [
  "Delhi",
  "Maharashtra",
  "Karnataka",
  "Telangana",
  "Tamil Nadu",
];

/* ------------------------
   CONFETTI
------------------------ */
const fireConfetti = (big = false) => {
  confetti({
    particleCount: big ? 200 : 40,
    spread: big ? 120 : 60,
    origin: { y: 0.8 },
  });
};

const ProfileSetup = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(1);

  const [fullName, setFullName] = useState("");
  const [instagramHandle, setInstagramHandle] = useState("");
  const [phone, setPhone] = useState("");
  const [discoveryContact, setDiscoveryContact] = useState({ email: "", phone: "" });
  const [upiId, setUpiId] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");

  // Follower fetching states
  const [fetchingFollowers, setFetchingFollowers] = useState(false);
  const [followersCount, setFollowersCount] = useState<number | null>(null);
  const [followersFetchError, setFollowersFetchError] = useState<string>("");
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualCountError, setManualCountError] = useState("");
  const [manualFollowersInput, setManualFollowersInput] = useState("");

  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [customCity, setCustomCity] = useState("");
  const [customState, setCustomState] = useState("");

  const [allNiches, setAllNiches] = useState<string[]>([]);
  const [selectedNiches, setSelectedNiches] = useState<string[]>([]);
  const [newNiche, setNewNiche] = useState("");

  // Profile image state
  const [profileImage, setProfileImage] = useState<File | null>(null);
  const [profileImagePreview, setProfileImagePreview] = useState<string>("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [lastFollowersFetch, setLastFollowersFetch] = useState<string | null>(null);

  useEffect(() => {
    const fetchProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setProfileLoadError(true);
        setProfileLoading(false);
        return;
      }

      const { data: profile, error } = await supabase
        .from('influencer_profiles')
        .select(`
          full_name,
          instagram_handle,
          followers_count,
          last_followers_fetch,
          city,
          state,
          niches,
          profile_image_url
        `)
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) setProfileLoadError(true);
      if (profile) {
        setFullName(profile.full_name || "");
        setInstagramHandle(profile.instagram_handle || "");
        setFollowersCount(profile.followers_count);
        setLastFollowersFetch(profile.last_followers_fetch);
        const [contact] = await readCreatorContacts({ userId: user.id }).catch(() => []);
        setPhone(contact?.phone_number || user.phone || "");
        setCity(profile.city || "");
        setState(profile.state || "");
        setSelectedNiches(profile.niches || []);
        setProfileImagePreview(profile.profile_image_url || "");

      } else if (!error) {
        setFullName(user.user_metadata?.full_name || "");
        setPhone(user.phone || "");
      }
      if (profile) {
        try {
          const [payout] = await readCreatorPayoutDetails({ userId: user.id });
          setUpiId(payout?.upi_id || "");
          setBankName(payout?.bank_name || "");
          setAccountNumber(payout?.account_number || "");
          setIfscCode(payout?.ifsc_code || "");
        } catch {
          toast.error("Couldn’t load saved payout details. You can update them in Payment Settings.");
        }
      }
      setProfileLoading(false);
    };

    void fetchProfile();
  }, [loadAttempt]);

  useEffect(() => {
    supabase
      .from("niches")
      .select("name")
      .then(({ data }) => {
        //@ts-ignore
        setAllNiches(data?.map((n) => n.name) || []);
      });
  }, []);

  const progress = step * 20; // 20% per step (5 steps total)

  const fetchInstagramFollowers = async () => {
    const handle = normalizeInstagramHandle(instagramHandle);
    if (!handle || fetchingFollowers) return;

    setFetchingFollowers(true);
    setFollowersFetchError("");
    setShowManualEntry(false);
    setManualCountError("");
    try {
      const { data, error } = await supabase.functions.invoke("fetch-instagram-followers", {
        body: { instagram_handle: handle },
      });
      if (error instanceof FunctionsHttpError) {
        const details = await error.context.json().catch(() => null);
        throw new Error(details?.error || "Instagram lookup is unavailable right now.");
      }
      if (error) throw error;
      if (!isFollowerCount(data?.followers_count)) {
        throw new Error(data?.error || "Instagram didn’t return a follower count.");
      }

      setFollowersCount(data.followers_count);
      const fetchedAt = typeof data.fetched_at === "string" && Number.isFinite(Date.parse(data.fetched_at))
        ? data.fetched_at : new Date().toISOString();
      setLastFollowersFetch(fetchedAt);
    } catch (error) {
      setFollowersFetchError(error instanceof Error ? error.message : "Instagram lookup failed.");
      setManualFollowersInput(followersCount === null ? "" : String(followersCount));
      setShowManualEntry(true);
    } finally {
      setFetchingFollowers(false);
    }
  };

  const handleManualFollowerSubmit = () => {
    const count = parseFollowers(manualFollowersInput);
    if (count === null) {
      setManualCountError("Enter a valid count, such as 0, 1250, or 12.5k.");
      return;
    }
    setFollowersCount(count);
    setManualCountError("");
    setLastFollowersFetch(null);
    setFollowersFetchError("");
    setShowManualEntry(false);
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be less than 5MB");
      return;
    }

    setProfileImage(file);

    const reader = new FileReader();
    reader.onloadend = () => {
      setProfileImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const removeImage = () => {
    setProfileImage(null);
    setProfileImagePreview("");
  };

  const uploadProfileImage = async (userId: string): Promise<string | null> => {
    if (!profileImage) return null;

    try {
      setUploadingImage(true);

      const fileExt = profileImage.name.split(".").pop();
      const fileName = `${userId}_${Date.now()}.${fileExt}`;
      const filePath = `profile-images/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from("influencer-assets")
        .upload(filePath, profileImage, {
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("influencer-assets")
        .getPublicUrl(filePath);

      return urlData.publicUrl;
    } catch (error) {
      console.error("Error uploading image:", error);
      toast.error("Failed to upload profile image");
      return null;
    } finally {
      setUploadingImage(false);
    }
  };

  const canProceed = () => {
    if (step === 1)
      return !!fullName.trim() && !!normalizeInstagramHandle(instagramHandle) && !!phone.trim() && followersCount !== null && !showManualEntry;
    if (step === 2) return true;
    if (step === 3) return city && state;
    if (step === 4) return selectedNiches.length > 0;
    if (step === 5) {
      const bankFields = [bankName.trim(), accountNumber.trim(), ifscCode.trim()];
      return bankFields.every(Boolean) || !bankFields.some(Boolean);
    }
    return false;
  };

  const nextStep = () => {
    if (!canProceed()) return;
    fireConfetti();
    setStep((s) => s + 1);
  };

  const submitProfile = async () => {
    const handle = normalizeInstagramHandle(instagramHandle);
    if (!handle || followersCount === null || submitting || !canProceed()) return;

    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in again to save your profile.");

      const profileImageUrl = profileImage ? await uploadProfileImage(user.id) : profileImagePreview;
      if (profileImage && !profileImageUrl) return;
      await saveOnboardingDiscoveryContact(discoveryContact);

      const fields = {
        full_name: fullName.trim(),
        instagram_handle: handle,
        instagram_profile_url: "https://instagram.com/" + handle,
        phone_number: phone.trim(),
        followers_count: followersCount,
        city,
        state,
        niches: selectedNiches,
        ...(profileImageUrl ? { profile_image_url: profileImageUrl } : {}),
        profile_completed: true,
        last_followers_fetch: lastFollowersFetch,
        ...(upiId.trim() ? { upi_id: upiId.trim() } : {}),
        ...(bankName.trim() && accountNumber.trim() && ifscCode.trim()
          ? { bank_name: bankName.trim(), account_number: accountNumber.trim(), ifsc_code: ifscCode.trim() }
          : {}),
      };
      const profiles = supabase.from("influencer_profiles");
      // An upsert reads EXCLUDED private fields, which the browser role cannot select.
      const updateOwnProfile = () => profiles.update(fields).eq("user_id", user.id).select("id");
      const updated = await updateOwnProfile().maybeSingle();
      if (updated.error) throw updated.error;
      if (!updated.data) {
        const inserted = await profiles.insert({ ...fields, user_id: user.id }).select("id").single();
        if (inserted.error?.code === "23505") {
          // Another submission may have created this user's row in the meantime.
          const retried = await updateOwnProfile().single();
          if (retried.error) throw inserted.error;
        } else if (inserted.error) {
          throw inserted.error;
        }
      }

      fireConfetti(true);
      toast.success("🎉 Campaigns unlocked!");
      await markProfileCompleted(queryClient, user.id);
      await queryClient.invalidateQueries({ queryKey: ["influencer-profile", user.id] });
      const campaignId = searchParams.get("campaign");
      navigate(campaignId ? "/dashboard/campaigns/all?campaign=" + encodeURIComponent(campaignId) : "/dashboard", { replace: true });
    } catch (error) {
      console.error("Error submitting profile:", error);
      toast.error(error instanceof Error ? error.message : "Your profile couldn’t be saved. Your entries are still here. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handlesignout = async () => {
    await supabase.auth.signOut();
    navigate("/login", { replace: true });
  };

  if (profileLoading) return <p className="p-8 text-center" role="status">Loading your profile…</p>;
  if (profileLoadError) return (
    <div className="space-y-3 p-8 text-center" role="alert">
      <p>We couldn’t load your profile.</p>
      <Button onClick={() => {
        setProfileLoadError(false);
        setProfileLoading(true);
        setLoadAttempt(attempt => attempt + 1);
      }}>Try again</Button>
    </div>
  );

  return (
    <div className="min-h-screen flex items-center justify-center relative">

      <div className="creator-page w-full max-w-md px-4 md:px-8 py-6 md:py-8 relative z-10">
        {/* PROGRESS BAR */}
        <div className="w-full bg-white/10 rounded-full h-2 mb-6 md:mb-8 overflow-hidden">
          <motion.div
            className="bg-gradient-to-r from-purple-500 to-pink-500 h-full"
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.4, ease: "easeOut" }}
          />
        </div>

        {/* STEP INDICATOR */}
        <h1 className="creator-title text-2xl md:text-3xl font-bold mb-1 text-center">
          Step {step} of 5
        </h1>
        <p className="text-white/60 text-center mb-6 md:mb-8 text-sm md:text-base">
          {step === 1 && "Let's get to know you"}
          {step === 2 && "Add your profile picture"}
          {step === 3 && "Your location"}
          {step === 4 && "Your content niches"}
          {step === 5 && "Payout Details (Optional)"}
        </p>

        {/* INPUTS */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-3 md:space-y-4"
          >
            {step === 1 && (
              <>
                <Input
                  placeholder="Full name"
                  className="h-11 text-base"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />

                <section className="min-w-0 space-y-3 rounded-xl border border-white/15 bg-black/20 p-3 sm:p-4">
                  <label htmlFor="instagram-handle" className="flex items-center gap-2 text-sm font-semibold">
                    <Instagram className="h-4 w-4" aria-hidden="true" /> Instagram profile
                  </label>
                  <Input
                    id="instagram-handle"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="@username or Instagram profile URL"
                    className="h-11 text-base"
                    disabled={fetchingFollowers}
                    value={instagramHandle}
                    onChange={(e) => {
                      const nextHandle = e.target.value;
                      setInstagramHandle(nextHandle);
                      if (normalizeInstagramHandle(nextHandle) === normalizeInstagramHandle(instagramHandle)) return;
                      setFollowersCount(null);
                      setLastFollowersFetch(null);
                      setManualFollowersInput("");
                      setManualCountError("");
                      setFollowersFetchError("");
                      setShowManualEntry(false);
                    }}
                  />
                  {instagramHandle.trim() && !normalizeInstagramHandle(instagramHandle) && (
                    <p className="text-sm text-amber-300">Enter a valid Instagram username or profile URL.</p>
                  )}

                  <div className="grid min-w-0 grid-cols-1 gap-2">
                    <Button type="button" className="h-auto min-h-10 w-full whitespace-normal py-2 text-center" onClick={fetchInstagramFollowers}
                      disabled={!normalizeInstagramHandle(instagramHandle) || fetchingFollowers}>
                      {fetchingFollowers && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                      {fetchingFollowers ? "Checking Instagram…" : followersCount === null ? "Fetch followers" : "Refresh count"}
                    </Button>
                    {!showManualEntry && (
                      <Button type="button" variant="ghost" className="h-auto min-h-10 w-full whitespace-normal py-2 text-center"
                        disabled={!normalizeInstagramHandle(instagramHandle) || fetchingFollowers}
                        onClick={() => {
                          setManualFollowersInput(followersCount === null ? "" : String(followersCount));
                          setShowManualEntry(true);
                        }}>
                        {followersCount === null ? "Enter count manually" : "Edit count manually"}
                      </Button>
                    )}
                  </div>

                  <div aria-live="polite" className="min-w-0 break-words">
                    {followersCount !== null && !showManualEntry && (
                      <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
                        <strong>{followersCount.toLocaleString()} followers</strong>
                        <span className="block text-white/65">{lastFollowersFetch ? "From Instagram" : "Entered manually"}</span>
                      </p>
                    )}
                    {followersFetchError && (
                      <p className="text-sm text-amber-300">{followersFetchError}</p>
                    )}
                  </div>

                  {showManualEntry && (
                    <div className="space-y-2 rounded-lg border border-white/10 p-3">
                      <label htmlFor="manual-followers" className="block text-sm font-medium">Follower count</label>
                      <div className="grid min-w-0 grid-cols-1 gap-2">
                        <Input id="manual-followers" className="min-w-0 w-full" placeholder="e.g. 1250 or 12.5k"
                          value={manualFollowersInput} aria-invalid={!!manualCountError}
                          aria-describedby={manualCountError ? "manual-followers-error" : undefined}
                          onChange={(e) => {
                            setManualFollowersInput(e.target.value);
                            setManualCountError("");
                          }}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            handleManualFollowerSubmit();
                          }}
                        />
                        <Button type="button" className="h-auto min-h-10 w-full whitespace-normal py-2" onClick={handleManualFollowerSubmit}>Use this count</Button>
                        {followersCount !== null && (
                          <Button type="button" variant="ghost" className="h-auto min-h-10 w-full whitespace-normal py-2" onClick={() => {
                            setShowManualEntry(false);
                            setFollowersFetchError("");
                            setManualCountError("");
                          }}>Keep previous</Button>
                        )}
                      </div>
                      {manualCountError && <p id="manual-followers-error" role="alert" className="text-sm text-amber-300">{manualCountError}</p>}
                    </div>
                  )}
                </section>

                <Input
                  placeholder="Account phone number"
                  aria-label="Account phone number"
                  className="h-11 text-base"
                  value={phone}
                  onChange={(e) =>
                    setPhone(e.target.value.replace(/[^0-9]/g, ""))
                  }
                />
                <OnboardingDiscoveryContact contact={discoveryContact} onChange={setDiscoveryContact} />
              </>
            )}

            {step === 2 && (
              <>
                <p className="text-sm md:text-base font-medium mb-4">
                  Upload your profile picture
                </p>

                {!profileImagePreview ? (
                  <label className="flex flex-col items-center justify-center w-full h-64 border-2 border-dashed border-white/20 rounded-lg cursor-pointer hover:border-white/40 transition-colors bg-white/5">
                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                      <Camera className="w-12 h-12 mb-3 text-white/60" />
                      <p className="mb-2 text-sm text-white/80">
                        <span className="font-semibold">Click to upload</span>{" "}
                        or drag and drop
                      </p>
                      <p className="text-xs text-white/60">
                        PNG, JPG or JPEG (MAX. 5MB)
                      </p>
                    </div>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      onChange={handleImageSelect}
                    />
                  </label>
                ) : (
                  <div className="relative">
                    <img
                      src={profileImagePreview}
                      alt="Preview"
                      className="w-full h-64 object-cover rounded-lg"
                    />
                    <button
                      onClick={removeImage}
                      className="absolute top-2 right-2 p-2 bg-red-500 hover:bg-red-600 rounded-full transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <div className="absolute bottom-2 left-2 right-2 bg-black/60 backdrop-blur-sm rounded-lg p-2">
                      <p className="text-xs text-white/80 text-center">
                        ✓ Image ready to upload
                      </p>
                    </div>
                  </div>
                )}

                <p className="text-xs text-white/60 text-center mt-2">
                  This photo will be visible to brands on your profile
                </p>
              </>
            )}

            {step === 3 && (
              <>
                <p className="text-sm md:text-base font-medium">
                  Where are you based?
                </p>

                <p className="text-xs md:text-sm mt-2">City</p>
                {DEFAULT_CITIES.map((c) => (
                  <label key={c} className="flex gap-2 text-sm md:text-base">
                    <Checkbox
                      checked={city === c}
                      onCheckedChange={() => setCity(c)}
                    />
                    {c}
                  </label>
                ))}
                <div className="flex gap-2 text-sm md:text-base">
                  <Input
                    placeholder="Add city"
                    className="h-11 text-base"
                    value={customCity}
                    onChange={(e) => setCustomCity(e.target.value)}
                  />
                  <Button
                    type="button"
                    className="h-11 text-sm md:text-base"
                    onClick={() => {
                      const clean = normalizeLabel(customCity);
                      if (clean) {
                        setCity(clean);
                        setCustomCity("");
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>
                {city && !DEFAULT_CITIES.includes(city) && (
                  <p className="text-[10px] md:text-xs text-green-400 mt-1">
                    ✅ Selected city:{" "}
                    <span className="text-sm md:text-base font-medium">
                      {city}
                    </span>
                  </p>
                )}

                <p className="text-xs md:text-sm mt-3 md:mt-4">State</p>
                {DEFAULT_STATES.map((s) => (
                  <label key={s} className="flex gap-2 text-sm md:text-base">
                    <Checkbox
                      checked={state === s}
                      onCheckedChange={() => setState(s)}
                    />
                    {s}
                  </label>
                ))}
                <div className="flex gap-2 text-sm md:text-base">
                  <Input
                    placeholder="Add state"
                    className="h-11 text-base"
                    value={customState}
                    onChange={(e) => setCustomState(e.target.value)}
                  />
                  <Button
                    type="button"
                    className="h-11 text-sm md:text-base"
                    onClick={() => {
                      const clean = normalizeLabel(customState);
                      if (clean) {
                        setState(clean);
                        setCustomState("");
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>
                {state && !DEFAULT_STATES.includes(state) && (
                  <p className="text-[10px] md:text-xs text-green-400 mt-1">
                    ✅ Selected state:{" "}
                    <span className="text-sm md:text-base font-medium">
                      {state}
                    </span>
                  </p>
                )}
              </>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <p className="text-sm md:text-base font-medium">
                  Select your content categories
                </p>
                <p className="text-xs text-white/60">
                  Pick at least one niche that best describes your content.
                </p>
                
                <div className="grid grid-cols-2 gap-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                  {allNiches.length > 0 ? (
                    allNiches.map((niche) => (
                      <label 
                        key={niche} 
                        className={cn(
                          "flex items-center gap-2 p-3 rounded-xl border transition-all cursor-pointer",
                          selectedNiches.includes(niche) 
                            ? "bg-primary/20 border-primary text-white" 
                            : "bg-white/5 border-white/10 text-white/60 hover:border-white/30"
                        )}
                      >
                        <Checkbox
                          checked={selectedNiches.includes(niche)}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setSelectedNiches([...selectedNiches, niche]);
                            } else {
                              setSelectedNiches(selectedNiches.filter(n => n !== niche));
                            }
                          }}
                          className="sr-only"
                        />
                        <Tag className={cn("h-3.5 w-3.5", selectedNiches.includes(niche) ? "text-primary" : "text-white/40")} />
                        <span className="text-sm font-medium">{niche}</span>
                      </label>
                    ))
                  ) : (
                    <div className="col-span-2 py-8 text-center text-white/40 italic">
                      Loading categories...
                    </div>
                  )}
                </div>

                <div className="flex gap-2 mt-4 pt-4 border-t border-white/10">
                  <Input
                    placeholder="Add custom niche"
                    className="h-10 text-sm"
                    value={newNiche}
                    onChange={(e) => setNewNiche(e.target.value)}
                    onKeyPress={(e) => {
                      if (e.key === 'Enter') {
                        const clean = normalizeLabel(newNiche);
                        if (clean && !allNiches.includes(clean)) {
                          setAllNiches([...allNiches, clean]);
                          setSelectedNiches([...selectedNiches, clean]);
                          setNewNiche("");
                        }
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-10"
                    onClick={() => {
                      const clean = normalizeLabel(newNiche);
                      if (clean && !allNiches.includes(clean)) {
                        setAllNiches([...allNiches, clean]);
                        setSelectedNiches([...selectedNiches, clean]);
                        setNewNiche("");
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div className="p-4 bg-purple-500/10 border border-purple-500/20 rounded-xl">
                  <p className="text-sm text-purple-200">
                    Add payment details now or finish setup and add them in Payment Settings.
                  </p>
                </div>
                
                <div className="space-y-1">
                  <label className="text-xs text-white/60 ml-1">UPI ID (Recommended)</label>
                  <Input
                    placeholder="username@okaxis"
                    className="h-11 text-base"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                  />
                </div>

                <div className="relative py-2">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-white/10" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-transparent px-2 text-white/40">OR BANK TRANSFER</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <Input
                    placeholder="Bank Name"
                    className="h-11 text-base"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                  />
                  <Input
                    placeholder="Account Number"
                    className="h-11 text-base"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                  />
                  <Input
                    placeholder="IFSC Code"
                    className="h-11 text-base uppercase"
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  />
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* ACTIONS */}
        <div className="flex justify-between mt-4 md:mt-6">
          {step > 1 && (
            <Button
              variant="ghost"
              onClick={() => setStep(step - 1)}
              className="h-11 text-sm md:text-base"
            >
              Back
            </Button>
          )}

          {step < 5 ? (
            <Button
              disabled={!canProceed() || fetchingFollowers}
              onClick={nextStep}
              className="h-11 text-sm md:text-base"
            >
              {fetchingFollowers ? "Fetching..." : "Next"}
            </Button>
          ) : (
            <Button
              disabled={!canProceed() || uploadingImage || submitting}
              onClick={submitProfile}
              className="h-11 text-sm md:text-base"
            >
              {uploadingImage ? "Uploading…" : submitting ? "Saving…" : "Finish setup"}
            </Button>
          )}
        </div>
        <div className="mt-3 md:mt-4 text-center">
          <button
            onClick={handlesignout}
            className="text-sm text-white/50 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProfileSetup;
