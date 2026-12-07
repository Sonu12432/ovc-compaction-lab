// Everything shown on the About page and in the footer lives here.
// Edit this one file to change names, links or contact details.

export const PROJECT = {
  title: 'OVC Compaction Lab',
  tagline: 'Measuring how offset-value coding removes repeated work when databases merge sorted data',
  type: 'B.Tech Project',
  date: 'December 2026',
  university: 'Delhi Technological University, New Delhi',
  programme: 'B.Tech in Mathematics and Computing',
  supervisor: 'Prof. Brij Kishore Tyagi',
  paper: {
    authors: 'Goetz Graefe, Soumya Sistla and Deepa Shree Chickballapur Venkatachalapathi',
    title: 'Offset-Value Coding in Database Query Execution',
    venue: 'ACM Transactions on Database Systems 51(4), Article 21, 2026',
    doi: 'https://doi.org/10.1145/3778176',
  },
};

// Phone numbers are kept here but hidden on the public site.
// Set showPhone to true if you want them displayed.
export const SHOW_PHONE = false;

export const TEAM = [
  {
    name: 'Siddharth Kalra',
    initials: 'SK',
    roll: '23/MC/152',
    role: 'C++ engine & benchmarks',
    work: [
      'Offset-value coding and the tournament tree of losers',
      'Heap + memcmp baseline and byte counters',
      'Compaction rules, prefix-compressed output, correctness tests',
      'Data generators and benchmark sweeps',
    ],
    skills: ['C++', 'Python', 'Data structures', 'PyTorch'],
    email: 'siddharthkalra2005@gmail.com',
    phone: '+91 8595833781',
    linkedin: 'https://www.linkedin.com/in/siddharth-kalra-188b842b3/',
    github: 'https://github.com/SiddharthKalra2005',
    portfolio: null,
  },
  {
    name: 'Sonu Saini',
    initials: 'SS',
    roll: '2K23/MC/154',
    role: 'API & dashboard',
    work: [
      'Express API that validates settings and launches the engine',
      'React dashboard and D3 visualisations',
      'Tournament tree step-through view',
      'Docker image and deployment on Render',
    ],
    skills: ['React', 'D3.js', 'Node.js / Express', 'Docker'],
    email: 'sonu2030saini@gmail.com',
    phone: '+91 8923936284',
    linkedin: 'https://www.linkedin.com/in/sonusaini12432',
    github: 'https://github.com/Sonu12432',
    portfolio: 'https://sonusaini-portfolio.vercel.app/',
  },
];
