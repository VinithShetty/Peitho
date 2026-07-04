"use client";
import { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { BRAND_VOICE, PLATFORM, BRAND_VOICE_LABEL, PLATFORM_LABEL } from "@/lib/domain/enums";
import type { BrandVoice, Platform } from "@/lib/domain/enums";
import { LIMITS } from "@/lib/config/constants";
import type { BriefInput } from "@/lib/validation/generate";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Segmented } from "@/components/ui/segmented";
import { Stepper } from "@/components/ui/stepper";
import { Button } from "@/components/ui/button";

const PLATFORM_HINT: Record<Platform, string> = {
  facebook: "Feed headline + primary text",
  instagram: "Opening line + caption",
  google_search: "RSA headline + description (clamped)",
  linkedin: "Professional headline + intro",
};

export function BriefForm({ onSubmit }: { onSubmit: (brief: BriefInput) => void }) {
  const [product, setProduct] = useState("");
  const [offer, setOffer] = useState("");
  const [audience, setAudience] = useState("");
  const [brandVoice, setBrandVoice] = useState<BrandVoice>("bold");
  const [brandNote, setBrandNote] = useState("");
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [variantCount, setVariantCount] = useState(4);

  const valid =
    product.trim().length >= 3 && offer.trim().length >= 3 && audience.trim().length >= 3;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit({
      product: product.trim(),
      offer: offer.trim(),
      audience: audience.trim(),
      brandVoice,
      brandNote: brandNote.trim(),
      platform,
      variantCount,
    });
  };

  const voiceOptions = useMemo(
    () => BRAND_VOICE.map((v) => ({ value: v, label: BRAND_VOICE_LABEL[v] })),
    [],
  );
  const platformOptions = useMemo(
    () => PLATFORM.map((p) => ({ value: p, label: PLATFORM_LABEL[p], hint: PLATFORM_HINT[p] })),
    [],
  );

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <Field label="Product or service" htmlFor="product">
        <Input
          id="product"
          value={product}
          onChange={(e) => setProduct(e.target.value)}
          maxLength={LIMITS.productMaxChars}
          placeholder="A focus timer that blocks distracting apps"
          autoFocus
        />
      </Field>

      <Field label="Offer" htmlFor="offer">
        <Input
          id="offer"
          value={offer}
          onChange={(e) => setOffer(e.target.value)}
          maxLength={LIMITS.offerMaxChars}
          placeholder="Free for 14 days, then $6/mo"
        />
      </Field>

      <Field label="Target audience" htmlFor="audience">
        <Input
          id="audience"
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          maxLength={LIMITS.audienceMaxChars}
          placeholder="Remote engineers who lose mornings to Slack"
        />
      </Field>

      <Field label="Brand voice">
        <Segmented ariaLabel="Brand voice" options={voiceOptions} value={brandVoice} onChange={setBrandVoice} />
        <Textarea
          value={brandNote}
          onChange={(e) => setBrandNote(e.target.value)}
          maxLength={LIMITS.noteMaxChars}
          rows={2}
          placeholder="Add a note (optional) — e.g. confident, a little dry, no hype words"
          className="mt-2"
        />
      </Field>

      <Field label="Platform">
        <Segmented ariaLabel="Platform" options={platformOptions} value={platform} onChange={setPlatform} />
        <p className="mt-1.5 text-sm text-ink-faint">{PLATFORM_HINT[platform]}</p>
      </Field>

      <Field label="Variants">
        <div className="flex items-center gap-3">
          <Stepper
            value={variantCount}
            min={LIMITS.variantCountMin}
            max={LIMITS.variantCountMax}
            onChange={setVariantCount}
            ariaLabel="Number of variants"
          />
          <span className="text-sm text-ink-faint">generated, then each scored independently</span>
        </div>
      </Field>

      <Button type="submit" variant="primary" size="lg" disabled={!valid} className="mt-1 w-full">
        <Sparkles size={16} />
        Generate {variantCount} variants
      </Button>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-label uppercase tracking-wider text-ink-muted">
        {label}
      </label>
      {children}
    </div>
  );
}
