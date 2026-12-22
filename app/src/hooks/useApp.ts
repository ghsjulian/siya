import { useState } from "react"
import type { Emotion } from "../types/types";


const useApp = () => {
    const [isChat, setChat] = useState<boolean>(false)
    const [emotion, setEmotion] = useState<Emotion>("smiling");
    const [modelStatus, setModelStatus] = useState<string>("LOADING");

    const toggleChat = () => {
        setChat(!isChat)
    }

    return {
        isChat,
        emotion,
        setEmotion,
        toggleChat, modelStatus, setModelStatus
    }
}

export default useApp