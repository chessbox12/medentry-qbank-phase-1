// Public reader navigation metadata. No readings or account data.
export const admissionsBase = '/university-admission/';
export const introductionPath = admissionsBase + 'introduction/uniadmissions/book/university-admissions-introduction/';
export const writtenPath = admissionsBase + 'written/uniadmissions/book/written-application-guide/';

export const admissionsBooks = {
  introduction: {
    title: 'Introduction',
    path: introductionPath,
    lessons: [
      ['Reading', 'Disclaimer', 1],
      ['Reading', 'Introduction', 2],
      ['Reading', 'What are the tests of aptitude?', 1],
      ['Reading', 'Why is the process so complicated?', 1],
      ['Reading', 'Where do I start?', 5],
      ['Reading', 'Additional tips from successful MedEntry students', 1],
      ['Reading', 'List of dental schools', 4],
      ['Reading', 'Useful Blogs', 1],
      ['Reading', 'Summary', 1],
    ],
  },
  written: {
    title: 'Written Application Guide',
    path: writtenPath,
    lessons: [
      ['Reading', 'Introduction', 2],
      ['Reading', 'What is a written application?', 1],
      ['Reading', 'What you need to demonstrate in the application', 2],
      ['Reading', 'How to begin', 4],
      ['Reading', 'How to approach common questions', 13],
      ['Reading', 'Important tips', 3],
      ['Reading', 'Examples', 8],
      ['Reading', 'A final word', 1],
    ],
  },
} as const;
