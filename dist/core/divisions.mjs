export const divisions={
  'eng.2':['Championship','3914','105759','E1'],
  'eng.3':['League One','3915','13709','E2'],
  'ger.2':['2. Bundesliga','3927','109313','D2'],
  'esp.2':['Segunda División','3921','27687','SP2'],
  'ita.2':['Serie B','3931','7067','I2'],
  'fra.2':['Ligue 2','3926','12829','F2'],
  'ned.2':['Eerste Divisie','3933','2018747','N2']
};
export const lowerSpecs=Object.fromEntries(Object.entries(divisions).map(([id,[name,espnId,catalog,csvCode]])=>
  [id,{name,espnId,catalog,csvCode,lower:true}]));
