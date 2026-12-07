import { useRoute, useTheme } from './lib/util.js';
import { Navbar, Footer } from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import HowItWorks from './pages/HowItWorks.jsx';
import Lab from './pages/Lab.jsx';
import TreeView from './pages/TreeView.jsx';
import Experiments from './pages/Experiments.jsx';
import About from './pages/About.jsx';

const PAGES = {
  '/': Home,
  '/how': HowItWorks,
  '/lab': Lab,
  '/tree': TreeView,
  '/experiments': Experiments,
  '/about': About,
};

export default function App() {
  const route = useRoute();
  const [theme, toggleTheme] = useTheme();
  const Page = PAGES[route] || Home;
  return (
    <>
      <Navbar route={route} theme={theme} toggleTheme={toggleTheme} />
      <main>
        <Page key={route} />
      </main>
      <Footer />
    </>
  );
}
