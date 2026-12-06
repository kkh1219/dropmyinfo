import { createContext, useReducer, type ReactNode } from 'react';
import {
  HomeFeedbackContext,
  feedbackReducer,
  initialFeedback,
  type FeedbackState,
} from './home-feedback';
export const HomeFeedbackManagedContext = createContext(false);
export const HomeFeedbackStateContext =
  createContext<FeedbackState>(initialFeedback);
export default function HomeFeedbackProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(feedbackReducer, initialFeedback);
  return (
    <HomeFeedbackManagedContext.Provider value={true}>
      <HomeFeedbackContext.Provider value={dispatch}>
        <HomeFeedbackStateContext.Provider value={state}>
          {children}
        </HomeFeedbackStateContext.Provider>
      </HomeFeedbackContext.Provider>
    </HomeFeedbackManagedContext.Provider>
  );
}
