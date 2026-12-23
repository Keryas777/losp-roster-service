export const BALANCE_RESOURCES={SC:"Or",HC:"Noyaux d’énergie"};
export function parseBalanceInput(text){
  const value=String(text??"").trim().replace(/[\s\u00a0\u202f]/g,"");
  if(value==="")return {valid:true,quantity:null};
  if(!/^\d+$/.test(value))return {valid:false};
  const quantity=Number(value);
  return Number.isSafeInteger(quantity)&&quantity>=0?{valid:true,quantity}:{valid:false};
}
export function normalizePersonalBalances(value){
  const result={};
  for(const key of Object.keys(BALANCE_RESOURCES)){
    const row=value?.[key];
    if(row&&Number.isSafeInteger(row.quantity)&&row.quantity>=0&&Number.isFinite(Date.parse(row.updatedAt)))
      result[key]={quantity:row.quantity,updatedAt:row.updatedAt,source:"manual"};
  }
  return result;
}
