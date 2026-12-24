/**
 * Common majors, with friendly labels and the exact names the GradBuddy Plan
 * API expects (taken from the live /v1/colleges/<id>/majors list).
 */
export interface MajorOption {
  label: string;
  value: string;
}

export const MAJOR_OPTIONS: MajorOption[] = [
  { label: 'Economics', value: 'Economics' },
  { label: 'Computer Science', value: 'Computer Science' },
  { label: 'Business Administration', value: 'Business Administration, Management and Operations' },
  { label: 'Nursing', value: 'Registered Nursing, Nursing Administration, Nursing Research and Clinical Nursing' },
  { label: 'Biology', value: 'Biology, General' },
  { label: 'Psychology', value: 'Psychology, General' },
  { label: 'Mechanical Engineering', value: 'Mechanical Engineering' },
  { label: 'Electrical Engineering', value: 'Electrical, Electronics and Communications Engineering' },
  { label: 'Civil Engineering', value: 'Civil Engineering' },
  { label: 'Chemical Engineering', value: 'Chemical Engineering' },
  { label: 'Computer Engineering', value: 'Computer Engineering' },
  { label: 'Biomedical Engineering', value: 'Biomedical/Medical Engineering' },
  { label: 'Aerospace Engineering', value: 'Aerospace, Aeronautical and Astronautical Engineering' },
  { label: 'Industrial Engineering', value: 'Industrial Engineering' },
  { label: 'Accounting', value: 'Accounting and Related Services' },
  { label: 'Finance', value: 'Finance and Financial Management Services' },
  { label: 'Marketing', value: 'Marketing' },
  { label: 'International Business', value: 'International Business' },
  { label: 'Political Science', value: 'Political Science and Government' },
  { label: 'English', value: 'English Language and Literature, General' },
  { label: 'History', value: 'History' },
  { label: 'Mathematics', value: 'Mathematics' },
  { label: 'Statistics', value: 'Statistics' },
  { label: 'Physics', value: 'Physics' },
  { label: 'Chemistry', value: 'Chemistry' },
  { label: 'Architecture', value: 'Architecture' },
  { label: 'Journalism', value: 'Journalism' },
  { label: 'Sociology', value: 'Sociology' },
  { label: 'Criminology', value: 'Criminology' },
  { label: 'Education (teaching)', value: 'Teacher Education and Professional Development, Specific Levels and Methods' },
  { label: 'Environmental Engineering', value: 'Environmental/Environmental Health Engineering' },
  { label: 'Music', value: 'Music' },
  { label: 'Fine Arts', value: 'Fine and Studio Arts' },
  { label: 'Theatre and Drama', value: 'Drama/Theatre Arts and Stagecraft' },
  { label: 'Film and Video', value: 'Film/Video and Photographic Arts' },
  { label: 'Philosophy', value: 'Philosophy' },
  { label: 'Construction Management', value: 'Construction Management' },
  { label: 'Design', value: 'Design and Applied Arts' },
];

/**
 * Accept a friendly label ("Nursing"), an exact API name, or a case-insensitive
 * match, and return the exact name the API expects. Unknown text is returned
 * trimmed, so the student can still type a major we did not list.
 */
export function normalizeMajor(input: string): string {
  const text = input.trim().replace(/\s+/g, ' ');
  if (!text) return '';
  const lower = text.toLowerCase();
  const byValue = MAJOR_OPTIONS.find((option) => option.value.toLowerCase() === lower);
  if (byValue) return byValue.value;
  const byLabel = MAJOR_OPTIONS.find((option) => option.label.toLowerCase() === lower);
  if (byLabel) return byLabel.value;
  return text;
}

/** The short label to show for a major value, or the value itself. */
export function majorLabel(value: string): string {
  const option = MAJOR_OPTIONS.find((item) => item.value.toLowerCase() === value.trim().toLowerCase());
  return option ? option.label : value;
}

export const US_STATES: { code: string; name: string }[] = [
  { code: 'AL', name: 'Alabama' },
  { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' },
  { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' },
  { code: 'DE', name: 'Delaware' },
  { code: 'DC', name: 'District of Columbia' },
  { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' },
  { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' },
  { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' },
  { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' },
  { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' },
  { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' },
  { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' },
  { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' },
  { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' },
  { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' },
  { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' },
  { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' },
  { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' },
  { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' },
  { code: 'WY', name: 'Wyoming' },
  { code: 'PR', name: 'Puerto Rico' },
  { code: 'GU', name: 'Guam' },
  { code: 'VI', name: 'U.S. Virgin Islands' },
  { code: 'AS', name: 'American Samoa' },
  { code: 'MP', name: 'Northern Mariana Islands' },
  { code: 'FM', name: 'Micronesia' },
  { code: 'MH', name: 'Marshall Islands' },
  { code: 'PW', name: 'Palau' },
];

export function stateName(code: string): string {
  return US_STATES.find((item) => item.code === code.toUpperCase())?.name ?? code.toUpperCase();
}
