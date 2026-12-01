export type ModerationDecisionBody={profile_id:string;profile_version:number;decision:'APPROVE'|'REJECT'};
export function validModerationDecisionBody(body:unknown):body is ModerationDecisionBody;
export function submitModerationDecision(input:{origin:string;bearer:string;caseId:string;body:ModerationDecisionBody;transport?:typeof fetch}):Promise<'decided'|'conflict'|'unavailable'>;

export type OfferModerationDecisionBody={offer_id:string;offer_revision:number;decision:'APPROVE'|'REJECT'};
export function validOfferModerationDecisionBody(body:unknown):body is OfferModerationDecisionBody;
export function submitOfferModerationDecision(input:{origin:string;bearer:string;caseId:string;body:OfferModerationDecisionBody;transport?:typeof fetch}):Promise<'decided'|'conflict'|'unavailable'>;
