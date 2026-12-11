import { AppFrame } from "@/components/layout/app-frame";
import { BeforeAfter, RoastUpload } from "@/components/v2/workflows";

export default function Home() {
  return (
    <AppFrame>
      <div className="v2-hero-canvas border-b border-[#E6E3DC]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-16 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <section className="lg:col-span-6">
              <p className="font-mono text-[11px] font-medium tracking-[0.08em] uppercase text-[#5C5A55] mb-4">
                Free Resume Diagnostic · No Signup
              </p>
              <h1 className="font-serif text-5xl lg:text-6xl font-normal tracking-[-0.02em] leading-[1.06] text-[#141413]">
                Your engineering story, stripped of fluff.
              </h1>
              <p className="mt-5 text-[15px] sm:text-base leading-[1.6] text-[#5C5A55] max-w-[60ch]">
                Upload your resume PDF for direct line-by-line scrutiny on what your bullets prove and what technical interviewers will question.
              </p>

              <div className="border-t border-[#E6E3DC] pt-6 mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#8A8780] block">
                    01
                  </span>
                  <span className="font-medium text-[#141413]">Evidence vs. Fluff</span>
                </div>
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#8A8780] block">
                    02
                  </span>
                  <span className="font-medium text-[#141413]">2 Honest Bullet Rewrites</span>
                </div>
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#8A8780] block">
                    03
                  </span>
                  <span className="font-medium text-[#141413]">Private by Default</span>
                </div>
              </div>
            </section>

            <div className="lg:col-span-6">
              <RoastUpload heroMode />
            </div>
          </div>
        </div>
      </div>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <section
          aria-label="What this roast checks"
          className="border-t border-[#E6E3DC] pt-12 pb-12"
        >
          <p className="v2-eyebrow mb-3">What This Roast Checks</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <span className="font-mono text-xs text-[#8A8780]">01 · VERBATIM QUOTES</span>
              <h3 className="mt-2 text-base font-semibold text-[#141413]">Evidence vs. fluff</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5C5A55]">
                Flags ungrounded adjectives like &ldquo;built scalable app&rdquo; matched directly to exact quotes from your uploaded PDF.
              </p>
            </div>
            <div>
              <span className="font-mono text-xs text-[#8A8780]">02 · ZERO FABRICATION</span>
              <h3 className="mt-2 text-base font-semibold text-[#141413]">Two honest bullet rewrites</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5C5A55]">
                Sharpens weak phrasing around real architecture and failure guards without inventing fake percentage metrics.
              </p>
            </div>
            <div>
              <span className="font-mono text-xs text-[#8A8780]">03 · CLASSMATE BOOST</span>
              <h3 className="mt-2 text-base font-semibold text-[#141413]">Verified peer unlock</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5C5A55]">
                Your first diagnostic needs zero login. Signing in unlocks Roast #2 plus 1 targeted JD alignment pass.
              </p>
            </div>
          </div>
        </section>

        <BeforeAfter />
      </main>
    </AppFrame>
  );
}
