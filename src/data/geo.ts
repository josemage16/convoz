export interface CountryCodeOption {
  code: string;
  label: string;
  country: string;
  placeholder: string;
}

export const INTERNATIONAL_PHONE_CODES: CountryCodeOption[] = [
  { code: '+598', label: '🇺🇾 Uruguay (+598)', country: 'Uruguay', placeholder: '94460486' },
  { code: '+54', label: '🇦🇷 Argentina (+54)', country: 'Argentina', placeholder: '1155551234' },
  { code: '+56', label: '🇨🇱 Chile (+56)', country: 'Chile', placeholder: '912345678' },
  { code: '+55', label: '🇧🇷 Brasil (+55)', country: 'Brasil', placeholder: '11912345678' },
  { code: '+595', label: '🇵🇾 Paraguay (+595)', country: 'Paraguay', placeholder: '981123456' },
  { code: '+57', label: '🇨🇴 Colombia (+57)', country: 'Colombia', placeholder: '3001234567' },
  { code: '+52', label: '🇲🇽 México (+52)', country: 'México', placeholder: '5512345678' },
  { code: '+51', label: '🇵🇪 Perú (+51)', country: 'Perú', placeholder: '987654321' },
  { code: '+591', label: '🇧🇴 Bolivia (+591)', country: 'Bolivia', placeholder: '71234567' },
  { code: '+593', label: '🇪🇨 Ecuador (+593)', country: 'Ecuador', placeholder: '991234567' },
  { code: '+58', label: '🇻🇪 Venezuela (+58)', country: 'Venezuela', placeholder: '4121234567' },
  { code: '+506', label: '🇨🇷 Costa Rica (+506)', country: 'Costa Rica', placeholder: '81234567' },
  { code: '+507', label: '🇵🇦 Panamá (+507)', country: 'Panamá', placeholder: '61234567' },
  { code: '+34', label: '🇪🇸 España (+34)', country: 'España', placeholder: '612345678' },
  { code: '+1', label: '🇺🇸 EE.UU. / Canadá (+1)', country: 'Estados Unidos', placeholder: '3055551234' },
  { code: '+44', label: '🇬🇧 Reino Unido (+44)', country: 'Reino Unido', placeholder: '7700900123' },
  { code: '+39', label: '🇮🇹 Italia (+39)', country: 'Italia', placeholder: '3123456789' },
  { code: 'other', label: '🌐 Otro código internacional', country: '', placeholder: '123456789' },
];

export const RESIDENCE_COUNTRIES: string[] = [
  'Uruguay',
  'Argentina',
  'Chile',
  'Brasil',
  'Paraguay',
  'Colombia',
  'México',
  'Perú',
  'Bolivia',
  'Ecuador',
  'Venezuela',
  'Costa Rica',
  'Panamá',
  'República Dominicana',
  'Guatemala',
  'El Salvador',
  'Honduras',
  'Nicaragua',
  'España',
  'Estados Unidos',
  'Canadá',
  'Italia',
  'Francia',
  'Reino Unido',
  'Alemania',
  'Portugal',
  'Israel',
  'Australia',
  'Otro país',
];
