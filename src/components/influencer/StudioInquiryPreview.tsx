import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StudioDialog } from "./StudioDialog";

const types = ["Reels", "Stories", "Product review", "Brand integration"];
const budgets = ["Under ₹25,000", "₹25,000 – ₹50,000", "₹50,000+"];

export default function StudioInquiryPreview({ name, open, onOpenChange }: {
  name: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const [type, setType] = useState(types[0]);
  const [budget, setBudget] = useState(budgets[1]);
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  return <StudioDialog open={open} title={"Work with " + name} onOpenChange={onOpenChange}>
    {submitted ? <div className="studio-dialog-description" role="status">
      <p>Inquiry preview complete. A live inquiry is sent from the public media kit.</p>
      <Button className="studio-button studio-dialog-submit" onClick={() => onOpenChange(false)}>Done</Button>
    </div> : <form onSubmit={event => { event.preventDefault(); setSubmitted(true); }}>
      <fieldset className="studio-inquiry-field">
        <legend>Type of campaign</legend>
        <div>{types.map(option => <button type="button" className="studio-chip" aria-pressed={option === type} key={option} onClick={() => setType(option)}>{option}</button>)}</div>
      </fieldset>
      <fieldset className="studio-inquiry-field">
        <legend>Budget expectation</legend>
        <div>{budgets.map(option => <button type="button" className="studio-chip" aria-pressed={option === budget} key={option} onClick={() => setBudget(option)}>{option}</button>)}</div>
      </fieldset>
      <label className="studio-dialog-field">Message
        <textarea placeholder={"Tell " + name + " about your campaign"} value={message} onChange={event => setMessage(event.target.value)} required />
      </label>
      <Button className="studio-button studio-dialog-submit" type="submit">Preview inquiry</Button>
    </form>}
  </StudioDialog>;
}
