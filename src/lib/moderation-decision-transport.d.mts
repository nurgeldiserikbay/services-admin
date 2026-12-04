export type ModerationDecisionBody={profile_id:string;profile_version:number;decision:'APPROVE'|'REJECT'};
export function validModerationDecisionBody(body:unknown):body is ModerationDecisionBody;
export function submitModerationDecision(input:{origin:string;bearer:string;caseId:string;body:ModerationDecisionBody;transport?:typeof fetch}):Promise<'decided'|'conflict'|'unavailable'>;

export type OfferModerationDecisionBody={offer_id:string;offer_revision:number;decision:'APPROVE'|'REJECT'};
export function validOfferModerationDecisionBody(body:unknown):body is OfferModerationDecisionBody;
export function submitOfferModerationDecision(input:{origin:string;bearer:string;caseId:string;body:OfferModerationDecisionBody;transport?:typeof fetch}):Promise<'decided'|'conflict'|'unavailable'>;

export type OfferReviewAdvanceBody={offer_id:string;offer_revision:number;state:'in_review'|'decision'};
export function validOfferReviewAdvanceBody(body:unknown):body is OfferReviewAdvanceBody;
export function submitOfferReviewAdvance(input:{origin:string;bearer:string;caseId:string;body:OfferReviewAdvanceBody;transport?:typeof fetch}):Promise<'advanced'|'conflict'|'unavailable'>;

export type ReviewModerationReason='PERSONAL_DATA'|'ABUSE'|'SPAM'|'UNVERIFIED_EXPERIENCE'|'IRRELEVANT_CONTENT'|'POLICY_COMPLIANT';
export type ReviewModerationBody={action:'START_REVIEW'|'PUBLISH'|'HIDE';expected_state:'SUBMITTED'|'UNDER_REVIEW'|'PUBLISHED';reason_code?:ReviewModerationReason};
export function validReviewModerationBody(body:unknown):body is ReviewModerationBody;
export function submitReviewModeration(input:{origin:string;bearer:string;reviewId:string;body:ReviewModerationBody;transport?:typeof fetch}):Promise<'decided'|'conflict'|'unavailable'>;
