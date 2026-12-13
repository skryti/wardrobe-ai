import Hero from '../components/home/Hero';
import ClosetPulse from '../components/home/ClosetPulse';
import TodaysLook from '../components/home/TodaysLook';
import LaundryCheck from '../components/home/LaundryCheck';

export default function HomeView() {
  return (
    <div className="mx-auto max-w-7xl space-y-14 px-4 py-8 sm:space-y-16 sm:px-6 sm:py-10 lg:px-8">
      <Hero />
      <ClosetPulse />
      <div className="grid gap-8 lg:grid-cols-[1fr_20rem] lg:items-start">
        <TodaysLook />
        <div className="lg:pt-[5.5rem]">
          <LaundryCheck />
        </div>
      </div>
    </div>
  );
}
