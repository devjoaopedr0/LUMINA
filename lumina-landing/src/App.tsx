import { MotionConfig } from "framer-motion";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/sections/Hero";
import { Bento } from "@/components/sections/Bento";
import { AppTour } from "@/components/sections/AppTour";
import { Audience } from "@/components/sections/Audience";
import { Offer } from "@/components/sections/Offer";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Faq } from "@/components/sections/Faq";
import { Community } from "@/components/sections/Community";
import { FinalCta } from "@/components/sections/FinalCta";

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Navbar />
      <main>
        <Hero />
        <Bento />
        <AppTour />
        <Audience />
        <Offer />
        <HowItWorks />
        <Faq />
        <Community />
        <FinalCta />
      </main>
      <Footer />
    </MotionConfig>
  );
}

export default App;
