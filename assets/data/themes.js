export const DEFAULT_THEME = Object.freeze({ family: 'wolframium', mode: 'dark' });

export const THEME_PROFILES = [
  {
    family: 'wolframium',
    name: 'Вольфрам',
    modes: {
      light: {
        canvas: '#ECEEEF', surface: '#F7F8F9', elevated: '#E3E6E9', hover: '#DCE0E4', active: '#D3D8DE',
        borderSubtle: '#CFD4DA', borderStrong: '#AEB6C0', specularTop: 'rgba(255, 255, 255, 0.70)',
        textPrimary: '#181B20', textSecondary: '#565E69', textDisabled: '#8F98A3',
        success: '#2E7D4F', warning: '#8F5F0C', danger: '#BA3434',
        accent: '#C85A17', accentHover: '#B04D12', accentActive: '#99410E', secondary: '#3B668C'
      },
      dark: {
        canvas: '#121417', surface: '#1A1D22', elevated: '#23272E', hover: '#2B3038', active: '#323842',
        borderSubtle: '#313742', borderStrong: '#454D5B', specularTop: 'rgba(255, 255, 255, 0.06)',
        textPrimary: '#E7EBF0', textSecondary: '#939CA8', textDisabled: '#5A626E',
        success: '#4CC38A', warning: '#E5B54F', danger: '#F26D6D',
        accent: '#F08A3C', accentHover: '#F59B56', accentActive: '#DC7628', secondary: '#6EA0CC'
      }
    }
  },
  {
    family: 'uranium',
    name: 'Уран',
    modes: {
      light: {
        canvas: '#ECEFE9', surface: '#F5F7F3', elevated: '#E1E6DD', hover: '#D7DDD2', active: '#CCD4C6',
        borderSubtle: '#C7D0C1', borderStrong: '#A7B49F', specularTop: 'rgba(255, 255, 250, 0.75)',
        textPrimary: '#161B17', textSecondary: '#505C52', textDisabled: '#88948A',
        success: '#2B754A', warning: '#8F5F0C', danger: '#BA3434',
        accent: '#2F7A3E', accentHover: '#256331', accentActive: '#1C4D26', secondary: '#3B6E68'
      },
      dark: {
        canvas: '#0D110E', surface: '#141915', elevated: '#1D241E', hover: '#252E27', active: '#2E3930',
        borderSubtle: '#2A352C', borderStrong: '#3F4F42', specularTop: 'rgba(118, 224, 92, 0.08)',
        textPrimary: '#E6ECE7', textSecondary: '#8E9E91', textDisabled: '#556157',
        success: '#4CC38A', warning: '#E5B54F', danger: '#F26D6D',
        accent: '#6CE058', accentHover: '#85EB73', accentActive: '#54C441', secondary: '#4DB8A8'
      }
    }
  },
  {
    family: 'aurum',
    name: 'Аурум',
    modes: {
      light: {
        canvas: '#EFECE6', surface: '#F8F6F2', elevated: '#E6E2DA', hover: '#DED9CF', active: '#D4CEC2',
        borderSubtle: '#D1CCC0', borderStrong: '#B5AE9E', specularTop: 'rgba(255, 253, 248, 0.75)',
        textPrimary: '#1A1815', textSecondary: '#5C574E', textDisabled: '#948E82',
        success: '#2D754A', warning: '#8F5F0C', danger: '#B83535',
        accent: '#9A7424', accentHover: '#82611C', accentActive: '#6B4F15', secondary: '#6E5D44'
      },
      dark: {
        canvas: '#11100E', surface: '#181613', elevated: '#211E1A', hover: '#292520', active: '#322D27',
        borderSubtle: '#2F2B24', borderStrong: '#464035', specularTop: 'rgba(212, 175, 55, 0.10)',
        textPrimary: '#EDEAE4', textSecondary: '#9A9386', textDisabled: '#5E5950',
        success: '#4CC38A', warning: '#E5B54F', danger: '#F26D6D',
        accent: '#D4AF37', accentHover: '#E0BE4B', accentActive: '#BD9A28', secondary: '#A69274'
      }
    }
  },
  {
    family: 'argentum',
    name: 'Аргентум',
    modes: {
      light: {
        canvas: '#ECEEF0', surface: '#F7F8F9', elevated: '#E4E7EA', hover: '#DCE0E5', active: '#D2D7DD',
        borderSubtle: '#CED3D9', borderStrong: '#AEB5BE', specularTop: 'rgba(255, 255, 255, 0.85)',
        textPrimary: '#141619', textSecondary: '#525862', textDisabled: '#8D949E',
        success: '#28754B', warning: '#8F5F0C', danger: '#BA3434',
        accent: '#2B3038', accentHover: '#1B1F24', accentActive: '#101216', secondary: '#426A8C'
      },
      dark: {
        canvas: '#101113', surface: '#17191C', elevated: '#202328', hover: '#282C32', active: '#31363E',
        borderSubtle: '#2E333B', borderStrong: '#464D58', specularTop: 'rgba(240, 244, 248, 0.14)',
        textPrimary: '#F0F2F5', textSecondary: '#969EA9', textDisabled: '#585F69',
        success: '#4CC38A', warning: '#E5B54F', danger: '#F26D6D',
        accent: '#D8DEE6', accentHover: '#EBF0F5', accentActive: '#BFC7D1', secondary: '#7AA8CC'
      }
    }
  },
  {
    family: 'cuprum',
    name: 'Купрум',
    modes: {
      light: {
        canvas: '#EFECE5', surface: '#F7F5F0', elevated: '#E6E1D8', hover: '#DDD7CC', active: '#D3CCC0',
        borderSubtle: '#D1C9BC', borderStrong: '#B5AA9A', specularTop: 'rgba(255, 252, 246, 0.75)',
        textPrimary: '#1C1815', textSecondary: '#5E554D', textDisabled: '#968C82',
        success: '#2B754A', warning: '#8F5F0C', danger: '#BA3434',
        accent: '#B5542D', accentHover: '#9C4522', accentActive: '#82371A', secondary: '#267368'
      },
      dark: {
        canvas: '#12100E', surface: '#191614', elevated: '#231F1C', hover: '#2C2723', active: '#36302B',
        borderSubtle: '#332D28', borderStrong: '#4A423B', specularTop: 'rgba(224, 122, 79, 0.10)',
        textPrimary: '#EFECE8', textSecondary: '#9E9389', textDisabled: '#615952',
        success: '#4CC38A', warning: '#E5B54F', danger: '#F26D6D',
        accent: '#E07A4F', accentHover: '#EB8D65', accentActive: '#C9663C', secondary: '#45B5A2'
      }
    }
  }
];

export function getThemeProfile(family) {
  return THEME_PROFILES.find((profile) => profile.family === family) ?? THEME_PROFILES[0];
}

export function normalizeTheme(family, mode) {
  const validFamily = THEME_PROFILES.some((profile) => profile.family === family)
    ? family
    : DEFAULT_THEME.family;
  const validMode = ['light', 'dark'].includes(mode) ? mode : DEFAULT_THEME.mode;
  return { family: validFamily, mode: validMode };
}
