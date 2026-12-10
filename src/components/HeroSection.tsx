import { useRevealAnimation } from '@/hooks/useRevealAnimation';

interface HeroSectionProps {
  onOpenBrandForm: () => void;
}

const HeroSection = ({ onOpenBrandForm }: HeroSectionProps) => {
  const { ref, isVisible } = useRevealAnimation();

  return (
    <section className="relative min-h-screen flex flex-col items-center justify-center text-center px-6 pt-20 z-10">
      <div
        ref={ref}
        className={`max-w-6xl transition-all duration-1000 ${
          isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-12'
        }`}
      >
        <h1 className="mx-auto mb-7 max-w-5xl font-heading text-5xl font-semibold leading-[.98] tracking-tighter sm:text-7xl lg:text-8xl">
          Your next campaign<br /><span className="text-primary">starts with a creator.</span>
        </h1>
        <p className="mx-auto mb-10 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Find creators, review applications, and manage deliverables and payouts in one workspace.
        </p>

        <div className="flex flex-col md:flex-row space-y-4 md:space-y-0 md:space-x-8 justify-center items-center">
          <button onClick={onOpenBrandForm} className="rounded-xl bg-primary px-7 py-3.5 text-sm font-bold text-primary-foreground hover:bg-primary/90">
            Request brand access
          </button>
          <a
            href="/login"
            className="text-[11px] font-black uppercase tracking-[0.4em] text-white flex items-center group"
          >
            Influencer Portal Entrance
            <svg
              className="ml-3 w-4 h-4 group-hover:translate-x-2 transition"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                d="M17 8l4 4m0 0l-4 4m4-4H3"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
