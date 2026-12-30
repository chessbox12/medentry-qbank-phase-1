// The legacy styles use literal colours in every route. Convert only known
// neutral surface, text and line tokens. Keep brand fills, diagrams, shadows,
// white-on-colour text and media intact. Native light-dark() follows the
// nearest colour scheme, including the separate exam player's light theme.
const ink = {
  '#000': '#fff', black: '#fff', '#111': '#f6f7f9', '#171717': '#f5f6f8',
  '#202020': '#f2f4f8', '#222': '#f2f4f8', '#232323': '#eef1f6', '#242424': '#eef1f6',
  '#252525': '#eff1f5', '#333': '#e6e8eb', '#444': '#dde1e7', '#494949': '#dce1e8',
  '#555': '#cfd5df', '#636363': '#c3cbd5', '#666': '#bdc6d2', '#6b7280': '#b4becc',
  '#6f6f6f': '#b4becc', '#777': '#b4becc', '#888': '#acb4c0', '#999': '#acb4c0',
  '#a7372f': '#ff9b95', '#b42318': '#ff9b95', '#2e72a8': '#85c3ff', '#215d8a': '#85c3ff',
  '#0d6daa': '#85c3ff', '#2b6ca5': '#85c3ff', '#dc2626': '#ff8d85',
  '#0f0f0f': '#f6f7f9', '#101010': '#f6f7f9', '#272727': '#eef1f6', '#363636': '#e6e8eb',
  '#3b3b3b': '#e6e8eb', '#3d3d3d': '#e6e8eb', '#3a3a3a': '#e6e8eb', '#454545': '#dde1e7',
  '#464646': '#dde1e7', '#4b4b4b': '#dde1e7', '#4e4e4e': '#dde1e7', '#4b5563': '#cfd5df',
  '#536273': '#c3cbd5', '#526476': '#c3cbd5', '#575757': '#cfd5df', '#5f6368': '#c3cbd5',
  '#646464': '#bdc6d2', '#656565': '#bdc6d2', '#667085': '#bdc6d2', '#606875': '#bdc6d2',
  '#737373': '#b4becc', '#192d42': '#eaf2fb', '#233345': '#eaf2fb', '#00558b': '#aad4ff',
  '#1969ae': '#85c3ff', '#157ac1': '#85c3ff', '#744900': '#ffdc93', '#ba372e': '#ff9b95',
  '#398522': '#a5db88', '#548025': '#a5db88', '#527b28': '#a5db88', '#649630': '#a5db88',
};
const surfaces = {
  white: '#20252e', '#fff': '#20252e', '#ffffff': '#20252e', '#fafafa': '#262d37',
  '#f9f9f9': '#262d37', '#f8f8f8': '#28303b', '#f7f7f7': '#28303b', '#f5f5f5': '#2b323d',
  '#f4f4f4': '#2b323d', '#f3f3f3': '#2b323d', '#f2f2f2': '#303945', '#f1f1f1': '#303945',
  '#eee': '#343d49', '#ececec': '#343d49', '#e7e7e7': '#151a20', '#e5e5e5': '#151a20',
  '#e5e7eb': '#424b57', '#fff4f2': '#402929', '#fee9e7': '#482828', '#feedeb': '#482828',
  '#fbfbfb': '#262d37', '#f9fafb': '#262d37', '#f7f8fa': '#28303b', '#f6f6f6': '#28303b',
  '#f4f4f5': '#2b323d', '#f0f0f0': '#303945', '#ededed': '#343d49', '#f3f6f9': '#2b323d',
  '#fef2f2': '#402929', '#fffafa': '#352829', '#fff8f7': '#352829', '#fff4f3': '#402929',
  '#fff2f1': '#402929', '#fff1f0': '#402929', '#fff1ef': '#402929', '#fff0ef': '#402929',
  '#fff0ed': '#402929', '#fdf0ef': '#402929', '#fbe0dc': '#482828', '#f6dfdc': '#482828',
  '#fcdad8': '#482828', '#fff4c8': '#47381d', '#fff4d7': '#47381d', '#ffe9cc': '#47381d',
  '#fff2e5': '#47381d', '#fff4e6': '#47381d', '#f8fbfe': '#25384b', '#eaf6ff': '#25384b',
  '#d1eaff': '#28496a', '#e3f2ff': '#25384b', '#edf1f6': '#293849', '#eef6fc': '#25384b',
  '#edf5fc': '#25384b',
};
const lines = ['#ccc', '#ddd', '#dedede', '#dedfe2', '#e0e0e0', '#e1e1e1', '#e5e5e5', '#e5e7eb',
  '#e6e6e6', '#eee', '#d7d7d7', '#f2f2f2', '#ececec', '#bdbdbd', '#f5f5f5'];

export function themedValue(property: string, value: string) {
  if (!value || /url\(|light-dark\(|gradient\(|["']/.test(value)) return value;
  const text = ['color', '--ink', '--muted'].includes(property);
  if (text && value === 'var(--red)') return 'light-dark(var(--red), #ff9389)';
  if (text && value === 'var(--blue)') return 'light-dark(var(--blue), #85c3ff)';
  const surface = ['background', 'background-color', '--soft'].includes(property);
  if (!text && !surface && !property.startsWith('border') && property !== '--line') return value;
  return value.replace(/#[\da-f]+\b|\b(?:white|black)\b/gi, token => {
    const key = token.toLowerCase();
    const palette: Record<string, string> = text ? ink : surfaces;
    const dark = text || surface ? palette[key] : lines.includes(key) ? '#48515e' : null;
    return dark ? 'light-dark(' + token + ', ' + dark + ')' : token;
  });
}
