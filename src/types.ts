export interface Source {bookId:string; page:number; quote:string; start?:number; end?:number; highlightId?:string}
export interface Highlight extends Source {id:string; color:string}
export interface Book {
 id:string; title:string; author:string; format:'pdf'|'epub'; pages:number; page:number; fraction:number; updated:number; cover?:string
}
export interface Note {id:string;title:string;body:string;tags:string[];links:string[];source?:Source;updated:number;created:number;pinned?:boolean}
export interface ReaderProps {
 book:Book; getBlob:(id:string)=>Promise<Blob>; highlights:Highlight[]; notes:Note[];
 onPosition:(page:number,fraction:number)=>void; onHighlight:(h:Highlight)=>void; onDeleteHighlight:(id:string)=>void;
 onNote:(source:Source)=>void; onCard:(source:Source)=>void; openNote:(id:string)=>void; onClose:()=>void;
 target?:Source; active:boolean
}
