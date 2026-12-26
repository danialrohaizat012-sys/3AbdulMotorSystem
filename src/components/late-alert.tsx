export type Late={late:number;reason:string|null};
export const warningStyle={color:'#ffc4c4',background:'#541f2a',border:'1px solid #ef626b',padding:12,borderRadius:12,width:'100%',overflowWrap:'anywhere' as const};
export function LateAlert({row}:{row?:Late}){
 if(!row?.late)return null;
 return <div style={warningStyle}>⚠ Lewat {row.late} minit · {row.reason||'Sebab tidak direkodkan'}</div>
}
