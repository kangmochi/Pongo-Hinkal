"use client";

import { useEffect, useMemo } from "react";
import { usePathname } from "next/navigation";

export function KyotoEffects() {
  const pathname = usePathname();

  // Deterministic 16px cryptographic digits matrix for Kyoto Dusk (04/20)
  const digits = useMemo(() => {
    let out = "";
    for (let i = 0; i < 5200; i++) {
      out += ((i * 13 + 7) % 10).toString();
    }
    return out;
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observed = new WeakSet<Element>();
    let io: IntersectionObserver | null = null;

    const show = (el: Element) => {
      el.classList.add("is-visible");
      if (io) io.unobserve(el);
    };

    if (!reduced && "IntersectionObserver" in window) {
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) show(e.target);
          }
        },
        { threshold: 0.02, rootMargin: "0px 0px 80px 0px" },
      );
    }

    const scanReveals = () => {
      const vh = window.innerHeight || 900;
      document.querySelectorAll<HTMLElement>(".reveal:not(.is-visible)").forEach((el) => {
        if (reduced || !io) {
          show(el);
          return;
        }
        const rect = el.getBoundingClientRect();
        // Immediately reveal anything already in or above the viewport (e.g. after #programs hash jump)
        if (rect.top <= vh + 120) {
          show(el);
          return;
        }
        if (!observed.has(el)) {
          observed.add(el);
          io.observe(el);
        }
      });
    };

    const scrollToHashAndReveal = () => {
      const rawHash = window.location.hash;
      if (rawHash && rawHash.length > 1) {
        const target = document.getElementById(decodeURIComponent(rawHash.slice(1)));
        if (target) {
          target.scrollIntoView({ behavior: "auto", block: "start" });
        }
      }
      scanReveals();
    };

    let scrollRaf = 0;
    const scheduleScan = () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        scanReveals();
      });
    };

    // Run immediately and after layout settles on client-side route transitions
    scrollToHashAndReveal();
    const rafId = requestAnimationFrame(scrollToHashAndReveal);
    const t1 = window.setTimeout(scrollToHashAndReveal, 90);

    // Belt-and-suspenders: catch any streamed/hydrated .reveal nodes
    const mo = new MutationObserver(scheduleScan);
    mo.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("hashchange", scrollToHashAndReveal);
    window.addEventListener("scroll", scheduleScan, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      window.clearTimeout(t1);
      mo.disconnect();
      if (io) io.disconnect();
      window.removeEventListener("hashchange", scrollToHashAndReveal);
      window.removeEventListener("scroll", scheduleScan);
    };
  }, [pathname]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (reduced || !fine) return;

    // 2. Pointer spotlight (--mx / --my) on .glass + subtle 3D tilt on .tilt-card
    let raf = 0;
    let lastX = 0;
    let lastY = 0;

    const update = () => {
      raf = 0;
      document.querySelectorAll<HTMLElement>(".glass").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -120 || r.top > window.innerHeight + 120) return;
        const x = ((lastX - r.left) / r.width) * 100;
        const y = ((lastY - r.top) / r.height) * 100;
        el.style.setProperty("--mx", `${x.toFixed(1)}%`);
        el.style.setProperty("--my", `${y.toFixed(1)}%`);
      });
    };

    const onMove = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(update);
    };

    const tiltHandlers: (() => void)[] = [];
    document.querySelectorAll<HTMLElement>(".tilt-card").forEach((card) => {
      const onCardMove = (e: MouseEvent) => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(1100px) rotateX(${(-py * 3.2).toFixed(2)}deg) rotateY(${(px * 3.8).toFixed(2)}deg)`;
      };
      const onCardLeave = () => {
        card.style.transform = "";
      };
      card.addEventListener("mousemove", onCardMove);
      card.addEventListener("mouseleave", onCardLeave);
      tiltHandlers.push(() => {
        card.removeEventListener("mousemove", onCardMove);
        card.removeEventListener("mouseleave", onCardLeave);
      });
    });

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
      tiltHandlers.forEach((fn) => fn());
    };
  }, [pathname]);

  return (
    <>
      <div className="lightfield" aria-hidden="true">
        <div className="blob b1" />
        <div className="blob b2" />
        <div className="blob b3" />
        <div className="blob b4" />
      </div>
      <div className="gridfield" aria-hidden="true" />
      <div className="digitsfield" aria-hidden="true">
        {digits}
      </div>
    </>
  );
}
